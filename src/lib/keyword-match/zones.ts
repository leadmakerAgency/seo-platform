import { countWords, findKeywords, quoteAround, type CompiledKeyword, type MatchLevel } from "./match"

/**
 * A page or article split into the places a keyword can sit, and the count of every keyword per
 * place (docs/plans/keyword-placement/00-plan.md, section 2c). Pure: browser and server.
 */

export const ZONES = ["address", "seo_title", "h1", "heading", "text", "meta", "alt", "inbound"] as const
export type Zone = (typeof ZONES)[number]

export const ZONE_LABEL: Record<Zone, string> = {
  address: "Web address",
  seo_title: "SEO title",
  h1: "Main heading",
  heading: "Heading",
  text: "Text",
  meta: "Meta description",
  alt: "Image description",
  inbound: "Links to it",
}

export type PageLinkText = { href: string; text: string }

export type PageText = {
  seoTitle: string | null
  meta: string | null
  h1: string[]
  headings: string[]
  /** Paragraphs, list items and table cells, in reading order. */
  text: string[]
  alts: string[]
  /** Links in the content to other pages (absolute addresses). */
  links: PageLinkText[]
  /** Reading order: "1" main heading, "h" heading, "t" text, one letter per block. */
  order?: string
}

export type ZoneCounts = Partial<Record<Zone, { exact: number; close: number }>>
export type Quote = { zone: Zone; level: MatchLevel; text: string }

export type Hit = {
  keywordId: string
  level: MatchLevel
  exact: number
  close: number
  zones: ZoneCounts
  /** In the first 100 words of the text. */
  early: boolean
  quotes: Quote[]
}

export const emptyPageText = (): PageText => ({
  seoTitle: null,
  meta: null,
  h1: [],
  headings: [],
  text: [],
  alts: [],
  links: [],
})

/** "/insurance/auto-home/" → ["insurance", "auto home"]: each part of the address is its own block. */
export function addressBlocks(path: string | null | undefined): string[] {
  if (!path) return []
  let p = path
  try {
    p = decodeURIComponent(path)
  } catch {
    // Keep the raw path when it isn't valid encoding.
  }
  return p
    .split(/[?#]/)[0]
    .split("/")
    .map((s) => s.replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_+.]+/g, " ").trim())
    .filter(Boolean)
}

const MAX_QUOTES = 3
/** Where the best quote comes from first. */
const QUOTE_ORDER: Zone[] = ["text", "heading", "h1", "seo_title", "meta", "alt"]

/** Every keyword that appears anywhere on the page, strongest places counted separately. */
export function matchPage(
  page: PageText,
  keywords: CompiledKeyword[],
  opts: { path?: string | null; inbound?: string[]; lang?: string | null } = {},
): Hit[] {
  const hits = new Map<string, Hit>()
  const add = (zone: Zone, block: string, wordsBefore: number | null) => {
    for (const m of findKeywords(block, keywords, opts.lang)) {
      let hit = hits.get(m.id)
      if (!hit) {
        hit = { keywordId: m.id, level: m.level, exact: 0, close: 0, zones: {}, early: false, quotes: [] }
        hits.set(m.id, hit)
      }
      hit[m.level]++
      if (m.level === "exact") hit.level = "exact"
      const z = (hit.zones[zone] ??= { exact: 0, close: 0 })
      z[m.level]++
      if (wordsBefore !== null && !hit.early && wordsBefore + countWords(block.slice(0, m.end)) <= 100) hit.early = true
      if (zone !== "address" && zone !== "inbound") {
        hit.quotes.push({ zone, level: m.level, text: quoteAround(block, m.start, m.end) })
      }
    }
  }

  for (const b of addressBlocks(opts.path)) add("address", b, null)
  if (page.seoTitle) add("seo_title", page.seoTitle, null)
  if (page.meta) add("meta", page.meta, null)
  for (const b of page.h1) add("h1", b, null)
  for (const b of page.headings) add("heading", b, null)
  let words = 0
  for (const b of page.text) {
    add("text", b, words)
    words += countWords(b)
  }
  for (const b of page.alts) add("alt", b, null)
  for (const b of opts.inbound ?? []) add("inbound", b, null)

  for (const hit of hits.values()) {
    hit.quotes = hit.quotes
      .sort(
        (a, b) =>
          Number(a.level === "close") - Number(b.level === "close") ||
          QUOTE_ORDER.indexOf(a.zone) - QUOTE_ORDER.indexOf(b.zone),
      )
      .filter((q, i, all) => all.findIndex((o) => o.text === q.text) === i)
      .slice(0, MAX_QUOTES)
  }
  return [...hits.values()]
}

/**
 * The only match is in links from other pages: the keyword isn't written on the page itself.
 */
export const onlyInbound = (h: Pick<Hit, "zones">) => Object.keys(h.zones).every((z) => z === "inbound")

/** The page's blocks in reading order (for the text preview). */
export function inOrder(p: PageText): { zone: "h1" | "heading" | "text"; text: string }[] {
  const at = { h1: 0, heading: 0, text: 0 }
  const lists = { h1: p.h1, heading: p.headings, text: p.text }
  const out: { zone: "h1" | "heading" | "text"; text: string }[] = []
  const take = (zone: "h1" | "heading" | "text") => {
    const text = lists[zone][at[zone]++]
    if (text !== undefined) out.push({ zone, text })
  }
  for (const c of p.order ?? "") take(c === "1" ? "h1" : c === "h" ? "heading" : "text")
  for (const zone of ["h1", "heading", "text"] as const) while (at[zone] < lists[zone].length) take(zone)
  return out
}

/** Words in the headings and text of a page. */
export function pageWords(p: PageText): number {
  return [...p.h1, ...p.headings, ...p.text].reduce((n, b) => n + countWords(b), 0)
}

/** A keyword that makes up more than about 2.5% of at least 200 words reads as repetition. */
export function usedALot(exact: number, keywordWords: number, totalWords: number): boolean {
  return totalWords >= 200 && exact >= 4 && (exact * keywordWords) / totalWords > 0.025
}
