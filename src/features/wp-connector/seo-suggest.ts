/**
 * AI suggestions for SEO titles and meta descriptions (docs/plans/wp-connector/06-on-page-seo-ui.md).
 * Pure: the page text Claude reads, the checks every suggestion must pass, and the Google
 * preview's truncation. Checked in scripts/wp-connector-check.ts. No server imports.
 */

import { cleanSeoText } from "./seo-fields"

/** What a good suggestion keeps to (Google shows about this much). */
export const SUGGEST_LIMITS = {
  titleMax: 60,
  titleMin: 25,
  descriptionMax: 155,
  descriptionMin: 70,
} as const

export type Suggestion = { title: string; description: string; why: string }

/** Characters as people (and Google) count them: code points. */
export const chars = (s: string) => [...s].length

const TEMPLATE = /%%[a-z0-9_]+%%|%[a-z0-9_]+%|\{\{?[a-z0-9_]+\}?\}/i

/** How often `keyword` appears in `text` as whole words, ignoring case. */
export function keywordCount(text: string, keyword: string): number {
  const k = keyword.trim().toLowerCase()
  if (!k) return 0
  const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, "giu")
  return [...text.toLowerCase().matchAll(re)].length
}

/** The tracked keyword that shares the most words with the page's title, address and text. */
export function bestKeyword(
  keywords: readonly string[],
  page: { title: string; url: string | null; text: string },
) {
  const hay = `${page.title} ${page.url ?? ""} ${page.text.slice(0, 3000)}`.toLowerCase()
  let best: { phrase: string; score: number } | null = null
  for (const phrase of keywords) {
    const words = phrase
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2)
    if (!words.length) continue
    const hits = words.filter((w) => hay.includes(w)).length
    const score = hits / words.length + (keywordCount(hay, phrase) > 0 ? 1 : 0)
    if (hits > 0 && (!best || score > best.score)) best = { phrase, score }
  }
  return best && best.score >= 0.5 ? best.phrase : null
}

/** Quotes Claude sometimes wraps an answer in, and straight quotes turned typographic. */
function tidy(s: string): string {
  let t = cleanSeoText(s)
  for (let i = 0; i < 2; i++) {
    const m = /^["'“”‘’«»](.*)["'“”‘’«»]$/.exec(t)
    if (!m) break
    t = m[1].trim()
  }
  return t
}

/**
 * One suggestion made safe to show, or the reason it was dropped. The keyword may appear at
 * most once in the title and once in the description (no stuffing).
 */
export function checkSuggestion(
  raw: { title?: unknown; description?: unknown; why?: unknown },
  opts: { keyword?: string | null } = {},
): { ok: true; suggestion: Suggestion } | { ok: false; reason: string } {
  const title = typeof raw.title === "string" ? tidy(raw.title) : ""
  const description = typeof raw.description === "string" ? tidy(raw.description) : ""
  const why = typeof raw.why === "string" ? cleanSeoText(raw.why).slice(0, 300) : ""
  if (!title || !description) return { ok: false, reason: "empty" }
  if (chars(title) > SUGGEST_LIMITS.titleMax + 5) return { ok: false, reason: "title too long" }
  if (chars(title) < SUGGEST_LIMITS.titleMin - 5) return { ok: false, reason: "title too short" }
  if (chars(description) > SUGGEST_LIMITS.descriptionMax + 5)
    return { ok: false, reason: "description too long" }
  if (chars(description) < SUGGEST_LIMITS.descriptionMin - 10)
    return { ok: false, reason: "description too short" }
  if (TEMPLATE.test(title) || TEMPLATE.test(description))
    return { ok: false, reason: "template variables" }
  if (/https?:\/\/|www\./i.test(title + description)) return { ok: false, reason: "a web address" }
  if (opts.keyword) {
    if (keywordCount(title, opts.keyword) > 1 || keywordCount(description, opts.keyword) > 1)
      return { ok: false, reason: "keyword repeated" }
  }
  return { ok: true, suggestion: { title, description, why } }
}

/** The checked suggestions (at most `max`), duplicates removed. */
export function checkSuggestions(
  raw: readonly { title?: unknown; description?: unknown; why?: unknown }[],
  opts: { keyword?: string | null; max?: number } = {},
): Suggestion[] {
  const out: Suggestion[] = []
  const seen = new Set<string>()
  for (const r of raw) {
    const c = checkSuggestion(r, opts)
    if (!c.ok) continue
    const key = `${c.suggestion.title.toLowerCase()}|${c.suggestion.description.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(c.suggestion)
    if (out.length >= (opts.max ?? 3)) break
  }
  return out
}

/**
 * Readable text of a page's HTML, at most `maxWords` words: scripts, styles, shortcodes and
 * tags removed, entities decoded, whitespace collapsed.
 */
export function pageText(html: string, maxWords = 2000): string {
  const text = html
    .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\[\/?[a-z_][^\]]*\]/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|br|tr|section|article)>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .replace(/(\.\s*){2,}/g, ". ")
    .trim()
  const words = text.split(" ")
  return words.length > maxWords ? `${words.slice(0, maxWords).join(" ")} …` : text
}

/**
 * The part of `text` that fits in `maxPx` (as Google cuts it, with "…"), using `measure` for
 * the width in pixels. Cuts at a word when it can.
 */
export function truncateToWidth(
  text: string,
  maxPx: number,
  measure: (s: string) => number,
): { text: string; cut: boolean } {
  if (measure(text) <= maxPx) return { text, cut: false }
  const ellipsis = " …"
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (measure(text.slice(0, mid) + ellipsis) <= maxPx) lo = mid
    else hi = mid - 1
  }
  let cut = text.slice(0, lo)
  const space = cut.lastIndexOf(" ")
  if (space > lo * 0.6) cut = cut.slice(0, space)
  return { text: `${cut.replace(/[\s,.;:–-]+$/, "")}${ellipsis}`, cut: true }
}

/** Google's desktop result: title about 580 px at 20 px Arial, description about 920 px at 14 px. */
export const SERP = {
  titlePx: 580,
  titleFont: "20px Arial",
  descriptionPx: 920,
  descriptionFont: "14px Arial",
} as const
