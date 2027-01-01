import type { PostType } from "./constants"

/**
 * The checks on a suggested post text, and how it's copied (plan 13, Phase 8). Pure. The AI writes;
 * these find what a person must look at: a near copy, a number nobody gave it, a risky promise.
 */

export type Suggestion = {
  title: string | null
  text: string
  /** The words in the text that should carry the link; null when none fit. */
  anchor: string | null
  /** What to look at before posting. */
  notes: string[]
}

/** The longest text a line can hold (the database checks the same number). */
export const MAX_DRAFT = 16_000

/** More shared six-word runs than this, and the text is called a near copy. */
export const COPY_LIMIT = 0.15

/** What each kind of post is, for the writer. */
export const TYPE_GUIDE: Record<PostType, string> = {
  blog_submission:
    "An original short article, 350 to 550 words: a clear opening, 3 or 4 short sections each with a plain heading on its own line, a short ending. It makes one point of the source in a new way for this site's readers; it is not a summary or a rewrite of the source.",
  guest_article:
    "An original guest article, 450 to 650 words: a clear opening, 3 or 4 short sections each with a plain heading on its own line, a short ending. Useful on its own for this site's readers, with no selling.",
  blog_sharing:
    "A short post of 60 to 120 words that shares the page: one useful point from it for these readers, then why the page is worth opening.",
  community_post:
    "A post of 70 to 150 words for a community: one useful point or lesson from the page, and one honest question to the members. It says openly that the writer works for the business.",
  qa_submission:
    "An answer of 80 to 180 words to the question given. Answer it directly in the first sentence, then the reasons. It says openly that the writer works for the business, and mentions the page only as a place to read more.",
  image_sharing:
    "The description of an image, 40 to 80 words: what it shows, the one useful point, and what the page explains. The title is at most 90 characters.",
  video_sharing: "The description of a video, 50 to 100 words: what the viewer learns, and what the page explains further.",
  document_sharing:
    "The description of a PDF or slides, 50 to 100 words: what is inside, who it helps, and what the page explains further.",
  profile_creation: "A company description of 60 to 120 words: what the business does, for whom and where.",
  other: "A short, useful post of 60 to 120 words that shares one point from the page.",
}

/** Kinds that are whole articles: they follow the site's length and end with a line about the author. */
export const isArticle = (type: PostType) => type === "guest_article" || type === "blog_submission"

export type WordRange = { min: number | null; max: number | null }

/** The length a site asks for, read from its rules ("at least 1,200 words", "600 to 900 words"). */
export function wordRange(rules: string | null | undefined): WordRange | null {
  const found =
    /(?:\b(at least|minimum(?: of)?|about|around|up to|at most|no more than|maximum(?: of)?|under)\s+)?(\d[\d,]*)(?:\s*(?:to|-|–)\s*(\d[\d,]*))?\s*(\+)?\s*words?\b(?:\s+(or more|minimum|or less|or fewer|maximum))?/gi
  for (const [, before, a, b, plus, after] of (rules ?? "").matchAll(found)) {
    const low = Number(a.replace(/,/g, ""))
    const high = b ? Number(b.replace(/,/g, "")) : null
    // "A bio of 50 words" isn't the article, and nobody asks for a book.
    if (low < 200 || low > 5000) continue
    if (high) return high > low ? { min: low, max: high } : null
    const word = (before ?? "").toLowerCase()
    if (/^(up to|at most|no more|maximum|under)/.test(word) || /less|fewer|maximum/i.test(after ?? "")) return { min: null, max: low }
    if (/^(about|around)/.test(word) && !after) return { min: Math.round(low * 0.9), max: Math.round(low * 1.15) }
    if (word || plus || after) return { min: low, max: null }
    return { min: Math.round(low * 0.9), max: Math.round(low * 1.15) }
  }
  return null
}

/**
 * The length to ask the writer for. It writes about a fifth less than it's asked, so the aim is well
 * over the least, but never over the most or what fits.
 */
export function aimFor({ min, max }: WordRange): { from: number; to: number; aim: number } {
  const from = min ?? Math.round((max ?? 600) * 0.7)
  const to = Math.min(max ?? Math.round(from * 1.5), 2000)
  return { from, to, aim: Math.round(Math.min(to, from * 1.35)) }
}

const count = (n: number) => n.toLocaleString("en-US")

/** "at least 1,200 words", "800 to 1,200 words", "at most 700 words" */
export const lengthLabel = ({ min, max }: WordRange) =>
  min && max ? `${count(min)} to ${count(max)} words` : min ? `at least ${count(min)} words` : `at most ${count(max ?? 0)} words`

export const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length

/** The words of the article itself: the line for the author box at the end doesn't count. */
export const articleWords = (s: string) => wordCount(s.replace(/\n\s*about the author\b[^\n]*\s*$/i, ""))

/** What's wrong with the length, or null. */
export function lengthProblem(text: string, range: WordRange | null): string | null {
  if (!range) return null
  const n = wordCount(text)
  const wrong = (range.min && n < range.min) || (range.max && n > range.max)
  return wrong ? `The article has ${count(n)} words, and the site asks for ${lengthLabel(range)}.` : null
}

/** What this kind of post is, at the length this site asks for. */
export function typeGuide(type: PostType, range: WordRange | null): string {
  if (!range || !isArticle(type)) return TYPE_GUIDE[type]
  const { from, to, aim } = aimFor(range)
  const parts = aim > 1000 ? "5 to 7 sections" : aim > 650 ? "4 to 6 sections" : "3 or 4 short sections"
  return TYPE_GUIDE[type]
    .replace(/\d+ to \d+ words/, `${count(from)} to ${count(to)} words, because this site asks for ${lengthLabel(range)} (aim for ${count(aim)})`)
    .replace("original short article", "original article")
    .replace("3 or 4 short sections", parts)
}

/** Shortens at the end of a sentence or a word, never inside one. */
export function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "))
  return stop > max / 2 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "")}…`
}

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)

const RUN = 6
function runs(s: string): Set<string> {
  const w = words(s)
  const out = new Set<string>()
  for (let i = 0; i + RUN <= w.length; i++) out.add(w.slice(i, i + RUN).join(" "))
  return out
}

/** The share (0 to 1) of `text` that also stands word for word in `other`. */
export function copied(text: string, other: string): number {
  const a = runs(text)
  if (a.size === 0) return 0
  const b = runs(other)
  let same = 0
  for (const r of a) if (b.has(r)) same++
  return same / a.size
}

/** The earlier text this one copies most, when it copies too much. */
export function nearCopy<T extends { text: string }>(text: string, earlier: T[]): T | null {
  let worst: { share: number; row: T } | null = null
  for (const row of earlier) {
    const share = copied(text, row.text)
    if (share > COPY_LIMIT && share > (worst?.share ?? 0)) worst = { share, row }
  }
  return worst?.row ?? null
}

const NUMBER = /[$€£₱]?\s?\d(?:[\d,.]*\d)?\s?%?/g
const bare = (n: string) => n.replace(/[^\d.]/g, "").replace(/^0+(?=\d)/, "")

/** Numbers in the text that none of its sources has. Counting up to ten ("3 tips") is fine. */
export function newNumbers(text: string, sources: string[]): string[] {
  const known = new Set(sources.flatMap((s) => s.match(NUMBER) ?? []).map(bare))
  const out: string[] = []
  for (const raw of text.match(NUMBER) ?? []) {
    const n = bare(raw)
    const plain = !/[$€£₱%]/.test(raw)
    if (known.has(n) || (plain && Number(n) <= 10)) continue
    const shown = raw.trim()
    if (!out.includes(shown)) out.push(shown)
  }
  return out
}

const RISKY =
  /\b(guarante\w*|cures?|cured|risk[- ]free|no risk|100% \w+|(?:best|lowest|cheapest) prices?|always approved|instant approval|everyone qualifies|clinically proven|doctor[- ]recommended|miracle|no side effects)\b/gi

/** Promises we don't make for a client: results, health, prices, approval (plan 4.7). */
export const riskyWords = (text: string) => [...new Set((text.match(RISKY) ?? []).map((w) => w.toLowerCase()))]

/** Tidies an AI text: no placeholders, no pasted address, no marks a plain box would show. */
export function cleanText(raw: string, url: string | null): string {
  let s = raw.replace(/\r\n?/g, "\n")
  // [words](address) keeps its words; the link is added when it's copied.
  s = s.replace(/\[([^\]\n]+)\]\(https?:\/\/[^)\s]+\)/g, "$1")
  s = s.replace(/\[[^\]\n]{1,40}\]/g, "")
  if (url) s = s.split(url).join("")
  return s
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\s*[—–]\s+/g, ", ")
    .replace(/—/g, ", ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** The anchor as it stands in the text, or null when it isn't there. */
export function anchorIn(text: string, anchor: string | null | undefined): string | null {
  const a = (anchor ?? "").replace(/\s+/g, " ").trim()
  if (a.length < 2 || a.length > 120) return null
  const at = text.toLowerCase().indexOf(a.toLowerCase())
  return at < 0 ? null : text.slice(at, at + a.length)
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/**
 * The text with its link, twice: for editors that take formatting (the words are the link) and for
 * plain boxes (the address stands at the end). Without words to link, the text goes alone: some
 * sites allow no link at all.
 */
export function withLink(text: string, anchor: string | null, url: string | null): { html: string; plain: string } {
  const safe = anchor?.trim() && url && /^https?:\/\/[^\s"<>]+$/i.test(url) ? url : null
  const a = safe ? anchorIn(text, anchor) : null
  const at = a ? text.indexOf(a) : -1
  const link = (label: string) => `<a href="${escape(safe!)}">${escape(label)}</a>`
  const body = a ? `${escape(text.slice(0, at))}${link(a)}${escape(text.slice(at + a.length))}` : escape(text)
  const html = body
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("")
  return {
    html: safe && !a ? `${html}<p>${link(safe)}</p>` : html,
    plain: safe ? `${text}\n\n${safe}` : text,
  }
}

/** Kinds the "Suggest the texts" button writes by itself: an answer needs its question first. */
export const needsQuestion = (p: { type: PostType; brief: string | null }) =>
  p.type === "qa_submission" && !p.brief?.trim()
