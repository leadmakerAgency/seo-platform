import { addDays } from "@/lib/dates"
import type { PostType } from "./constants"
import { liveLinkKey } from "./url"

/**
 * Turns pasted text or a spreadsheet into links for the Link report (plan 13, Phase 6). Pure: the
 * preview runs in the browser and nothing is saved here. It reads what people really paste: a plain
 * list of links, a block copied from Google Sheets, and the outside company's weekly file with its
 * title bars ("Blog Sharing Report for …") and S.No / Website / Live Link columns.
 */

export type RawCell = { text: string; link?: string }
export type RawSheet = { name: string | null; rows: RawCell[][] }

export type FoundLink = {
  url: string
  siteName: string | null
  type: PostType | null
  /** Its own date column; null: the date chosen for the whole list. */
  liveOn: string | null
  title: string | null
  targetUrl: string | null
}
/** `noLink`: lines that look like an entry but have no address in them. */
export type Parsed = { links: FoundLink[]; noLink: string[] }

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const TITLES: [RegExp, PostType][] = [
  [/q\s*(&|and|\+|n)\s*a\b|\bqa\b|question|answer/, "qa_submission"],
  [/profile|director(y|ies)|listing|citation/, "profile_creation"],
  [/image|photo|infographic|pinterest/, "image_sharing"],
  [/video/, "video_sharing"],
  [/document|\bpdf\b|\bppt\b|slide|presentation/, "document_sharing"],
  [/guest/, "guest_article"],
  [/forum|communit/, "community_post"],
  [/blog\s*shar|social\s*(shar|bookmark)|bookmark/, "blog_sharing"],
  [/(blog|article)\s*(submission|post|publish)/, "blog_submission"],
]

/** The type a tab, a title bar or a Type column names ("Q&A Submission", "image_sharing"). */
export function typeFromTitle(text: string | null | undefined): PostType | null {
  const t = (text ?? "").toLowerCase().replace(/_/g, " ")
  return TITLES.find(([re]) => re.test(t))?.[1] ?? null
}

const HOSTS: [RegExp, PostType][] = [
  [/^(quora\.com|answers\.com|stackexchange\.com|stackoverflow\.com)$/, "qa_submission"],
  [/^(pinterest(\.[a-z]+){1,2}|pin\.it|postimg\.cc|ibb\.co|imgbb\.com|imgur\.com|flickr\.com|gifyu\.com|freeimage\.host|instagram\.com)$/, "image_sharing"],
  [/^(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|tiktok\.com)$/, "video_sharing"],
  [/^(slideshare\.net|scribd\.com|issuu\.com|calameo\.com|speakerdeck\.com)$/, "document_sharing"],
  [/^(reddit\.com|facebook\.com|discord\.(com|gg)|band\.us)$/, "community_post"],
  [/^(crunchbase\.com|about\.me|gravatar\.com|peerlist\.io|f6s\.com|producthunt\.com)$/, "profile_creation"],
  [/^(medium\.com|substack\.com|tumblr\.com|blogspot\.com|wordpress\.com)$/, "blog_sharing"],
]

/** The likely type of a link from its site; null when the site doesn't say. */
export function guessType(url: string): PostType | null {
  const key = liveLinkKey(url)
  if (!key) return null
  const host = key.split(/[/?]/)[0]
  const path = key.slice(host.length)
  if (/(^|\.)linkedin\.com$/.test(host)) return /^\/(company|in)\//.test(path) ? "profile_creation" : "blog_sharing"
  // "skin.quora.com" and "name.medium.com" are places on those sites.
  const parts = host.split(".")
  for (let i = 0; i < parts.length - 1; i++) {
    const at = parts.slice(i).join(".")
    const hit = HOSTS.find(([re]) => re.test(at))
    if (hit) return hit[1]
  }
  return null
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"

function iso(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d))
  if (y < 2000 || y > 2100 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null
  return date.toISOString().slice(0, 10)
}

/**
 * A date written so it can't be misread, anywhere in the text: "2026-11-21", "21-Nov-2026",
 * "Nov 21, 2026", "21/11/2026". "05/06/2026" could be two dates, so it gives null.
 */
export function findDate(text: string): string | null {
  const t = text.toLowerCase().replace(/_/g, " ")
  let m = /(?<!\d)(20\d\d)[-./ ](\d{1,2})[-./ ](\d{1,2})(?!\d)/.exec(t)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[-./, ]*${MONTH}[-./, ]*(20\\d\\d)(?!\\d)`).exec(t)
  if (m) return iso(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1])
  m = new RegExp(`(?<![a-z])${MONTH}[-./, ]*(\\d{1,2})(?:st|nd|rd|th)?[-./, ]+(20\\d\\d)(?!\\d)`).exec(t)
  if (m) return iso(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2])
  m = /(?<!\d)(\d{1,2})[-./](\d{1,2})[-./](20\d\d)(?!\d)/.exec(t)
  if (m) {
    const [a, b] = [+m[1], +m[2]]
    if (a === b || (a > 12 && b <= 12)) return iso(+m[3], b, a)
    if (b > 12 && a <= 12) return iso(+m[3], a, b)
  }
  return null
}

/** A date cell. Spreadsheets keep a real date as a number of days since 1899-12-30. */
function cellDate(text: string): string | null {
  const n = /^(\d{5})(\.\d+)?$/.exec(text.trim())
  return n ? addDays("1899-12-30", Number(n[1])) : findDate(text)
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

const FULL = /^https?:\/\/[^\s/?#]+\.[^\s]+$/i
/** "pin.it/3abc": an address without https://. It needs a path, so a site's name isn't taken for a link. */
const BARE = /^(?:[a-z0-9-]+\.)+[a-z]{2,24}\/[^\s]+$/i
const DOMAIN = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,24}\/?$/i

/** Without the signs a sentence or a list leaves around an address. A ")" stays when the address opened it. */
function trimUrl(raw: string): string {
  let s = raw.replace(/^[<("'[]+/, "")
  for (;;) {
    const next = s.replace(/[>"'\],;.!]+$/, "")
    const open = next.split("(").length < next.split(")").length
    s = open && next.endsWith(")") ? next.slice(0, -1) : next
    if (s === next) return s
  }
}

/** Google wraps some links as google.com/url?q=…; the post's own address is inside. */
function unwrap(url: string): string {
  if (!/^https?:\/\/(www\.)?google\.[a-z.]+\/url\?/i.test(url)) return url
  try {
    const q = new URL(url).searchParams
    const real = q.get("q") ?? q.get("url")
    return real && FULL.test(real) ? real : url
  } catch {
    return url
  }
}

const isRoot = (url: string) => /^https?:\/\/[^/?#]+\/?$/i.test(url)

/** The address in a cell. What it shows wins, unless it's cut short ("https://site.com/po…"). */
function cellUrl(cell: RawCell | undefined, loose = false): string | null {
  if (!cell) return null
  const text = cell.text.trim()
  const cut = /(…|\.\.\.)$/.test(text)
  if (!cut && FULL.test(text)) return trimUrl(unwrap(text))
  if (cell.link && FULL.test(cell.link)) return trimUrl(unwrap(cell.link))
  if (cut) return null
  const inside = /https?:\/\/[^\s"<>]+/i.exec(text)?.[0]
  if (inside && FULL.test(inside)) return trimUrl(unwrap(inside))
  return loose && BARE.test(text) ? `https://${trimUrl(text)}` : null
}

/** "https://www.symbaloo.com/" → "symbaloo.com"; a name stays as it is. */
function siteLabel(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  if (/^https?:\/\//i.test(t)) return liveLinkKey(t)?.split(/[/?]/)[0] ?? null
  return (DOMAIN.test(t) ? t.toLowerCase().replace(/^www\./, "").replace(/\/$/, "") : t).slice(0, 200)
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

type Column = "link" | "website" | "type" | "date" | "target" | "title"
/** Header names, letters only. The first name found wins, so "Live Link" beats a plain "Link". */
const HEADERS: Record<Column, string[]> = {
  link: ["livelink", "livelinks", "liveurl", "approvedlink", "approvedlinks", "publishedlink", "publishedurl", "postlink",
    "posturl", "profilelink", "profileurl", "submissionlink", "submissionurl", "backlink", "backlinks", "link", "links", "url", "urls"],
  website: ["website", "websites", "websitename", "sitename", "site", "websiteurl", "siteurl", "domain", "platform"],
  type: ["type", "activity", "category", "task"],
  date: ["date", "liveon", "livedate", "dateposted", "postedon", "publishedon", "submissiondate"],
  target: ["pagelinkedto", "targeturl", "targetpage", "targetlink", "landingpage"],
  title: ["title", "posttitle", "whatwasposted"],
}
const COUNTER = ["sno", "srno", "slno", "serialno", "no", "number"]

const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "")

function headerOf(row: RawCell[]): Partial<Record<Column, number>> | null {
  if (row.some((c) => /https?:\/\//i.test(c.text))) return null
  const names = row.map((c) => letters(c.text))
  const cols: Partial<Record<Column, number>> = {}
  for (const column of Object.keys(HEADERS) as Column[]) {
    const at = HEADERS[column].map((h) => names.indexOf(h)).find((i) => i >= 0)
    if (at !== undefined) cols[column] = at
  }
  const known = Object.keys(cols).length + (names.some((n) => COUNTER.includes(n)) ? 1 : 0)
  return cols.link !== undefined || known >= 2 ? cols : null
}

/** A title bar changes the type of the rows under it. Gives undefined when it says nothing about it. */
function sectionType(text: string): PostType | null | undefined {
  const type = typeFromTitle(text)
  if (type) return type
  // "Press Release Report for …" starts a section we have no name for; "Weekly Work Report" doesn't.
  return /\breport\b/i.test(text) && !/\b(weekly|monthly|work)\b/i.test(text) ? null : undefined
}
const isTitle = (text: string) => /\breport\b/i.test(text) || (typeFromTitle(text) !== null && text.length <= 80)

export function parseTable(sheet: RawSheet): Parsed {
  const out: Parsed = { links: [], noLink: [] }
  let section = typeFromTitle(sheet.name)
  let cols: Partial<Record<Column, number>> = {}
  for (const row of sheet.rows) {
    const filled = row.filter((c) => c.text.trim() || c.link)
    if (filled.length === 0) continue
    const header = headerOf(row)
    if (header) {
      cols = header
      continue
    }
    const text = (c: Column) => (cols[c] === undefined ? "" : (row[cols[c]]?.text.trim() ?? ""))

    let url = cols.link === undefined ? null : cellUrl(row[cols.link], true)
    if (!url) {
      const found = row
        .filter((_, i) => i !== cols.target && i !== cols.website)
        .map((c) => cellUrl(c, true))
        .filter((u): u is string => u !== null)
      url = found.findLast((u) => !isRoot(u)) ?? found.at(-1) ?? null
    }
    if (!url) {
      if (filled.length === 1 && isTitle(filled[0].text)) {
        const next = sectionType(filled[0].text)
        if (next !== undefined) section = next
      } else if (filled.some((c) => /[a-z]/i.test(c.text))) {
        out.noLink.push(filled.map((c) => c.text.trim()).join(" · ").slice(0, 120))
      }
      continue
    }

    const site = text("website") || row.map((c) => c.text.trim()).find((t) => DOMAIN.test(t)) || ""
    const target = cols.target === undefined ? null : cellUrl(row[cols.target])
    out.links.push({
      url,
      siteName: siteLabel(site),
      type: typeFromTitle(text("type")) ?? section ?? guessType(url),
      liveOn: text("date") ? cellDate(text("date")) : null,
      title: text("title").slice(0, 300) || null,
      targetUrl: target,
    })
  }
  return out
}

/** Cells of a CSV or tab-separated text; quoted cells may hold the separator and line breaks. */
export function splitCells(text: string, separator: string): RawCell[][] {
  const rows: RawCell[][] = []
  let row: RawCell[] = []
  let cell = ""
  let quoted = false
  const s = text.replace(/^\uFEFF/, "")
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') cell += s[++i]
      else quoted = false
    } else if (c === '"' && cell === "") quoted = true
    else if (c === separator) {
      row.push({ text: cell })
      cell = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++
      rows.push([...row, { text: cell }])
      row = []
      cell = ""
    } else cell += c
  }
  if (cell || row.length) rows.push([...row, { text: cell }])
  // Our own CSV puts a ' before text a spreadsheet would run as a formula.
  return rows.map((r) => r.map((x) => ({ text: x.text.replace(/^'(?=[=+\-@])/, "") })))
}

/** A .csv file: the separator is whichever its first filled line uses most. */
export function parseCsv(text: string): Parsed {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? ""
  const separator = [",", ";", "\t"].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  return parseTable({ name: null, rows: splitCells(text, separator) })
}

/** What someone pastes: cells copied from a spreadsheet, or plain lines with one or more links. */
export function parsePaste(text: string): Parsed {
  if (text.includes("\t")) return parseTable({ name: null, rows: splitCells(text, "\t") })
  const lines = text.split(/\r?\n/)
  if (lines.some((l) => l.includes(",") && headerOf(splitCells(l, ",")[0] ?? []))) return parseCsv(text)

  const out: Parsed = { links: [], noLink: [] }
  let section: PostType | null = null
  for (const raw of lines) {
    const line = raw.trim().replace(/^(\d+[.)]|[-*•])\s+/, "")
    if (!line) continue
    const urls = (line.match(/https?:\/\/[^\s"<>]+/gi) ?? [])
      .flatMap((u) => u.split(/,(?=https?:\/\/)/i))
      .map((u) => trimUrl(unwrap(u)))
      .filter((u) => FULL.test(u))
    if (urls.length === 0)
      urls.push(...line.split(/\s+/).map(trimUrl).filter((w) => BARE.test(w)).map((w) => `https://${w}`))
    // "https://dev.to  https://dev.to/a-post": the first is the site, the second the link.
    const host = (u: string) => liveLinkKey(u)?.split(/[/?]/)[0]
    const links = urls.filter((u) => !isRoot(u) || !urls.some((o) => o !== u && !isRoot(o) && host(o) === host(u)))
    if (links.length === 0) {
      if (isTitle(line)) {
        const next = sectionType(line)
        if (next !== undefined) section = next
      } else if (/[a-z]/i.test(line) && !/^(s\.?\s*no\.?|website|live links?|approved links?)\b/i.test(line)) out.noLink.push(line.slice(0, 120))
      continue
    }
    for (const url of links)
      out.links.push({ url, siteName: null, type: section ?? guessType(url), liveOn: null, title: null, targetUrl: null })
  }
  return out
}

// ---------------------------------------------------------------------------
// The preview
// ---------------------------------------------------------------------------

/** new: will be saved. The others are left out, each with its reason. */
export type LinkState = "new" | "saved" | "twice" | "own" | "invalid"
export type PreviewLink = FoundLink & { key: string; state: LinkState }

/** The client's own host from its website, for "that's the client's own site". */
export function hostOf(website: string | null): string | null {
  if (!website?.trim()) return null
  return liveLinkKey(/^https?:\/\//i.test(website) ? website : `https://${website.trim()}`)?.split(/[/?]/)[0] ?? null
}

/** Marks what is already saved, listed twice, or not a link we can keep. Later copies are left out. */
export function reviewLinks(links: FoundLink[], ctx: { saved: Set<string>; ownHost: string | null; today: string }): PreviewLink[] {
  const seen = new Map<string, PreviewLink>()
  return links.map((l) => {
    const key = liveLinkKey(l.url)
    const host = key?.split(/[/?]/)[0] ?? ""
    const item: PreviewLink = { ...l, key: key ?? l.url, state: "new", liveOn: l.liveOn && l.liveOn <= ctx.today ? l.liveOn : null }
    if (!key || !host.includes(".") || l.url.length > 2000) item.state = "invalid"
    else if (ctx.ownHost && (host === ctx.ownHost || host.endsWith(`.${ctx.ownHost}`))) item.state = "own"
    else if (ctx.saved.has(key)) item.state = "saved"
    else {
      const first = seen.get(key)
      if (first) {
        item.state = "twice"
        // The company's first tab repeats every section; keep what a later copy knows better.
        first.type ??= item.type
        first.siteName ??= item.siteName
      } else seen.set(key, item)
    }
    return item
  })
}
