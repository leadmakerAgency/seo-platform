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
 * plain boxes (the address stands at the end).
 */
export function withLink(text: string, anchor: string | null, url: string | null): { html: string; plain: string } {
  const safe = url && /^https?:\/\/[^\s"<>]+$/i.test(url) ? url : null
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
