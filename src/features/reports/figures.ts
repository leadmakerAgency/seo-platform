import { formatNumber } from "@/lib/format"
import { SECTION_KEYS, type RankingsBlock, type RankKeywordRow, type ReportData, type SectionKey, type SectionState } from "./types"

/**
 * The report's figures as plain data, shared by the web view (components/) and the PDF (pdf/),
 * so both always show the same numbers and wording.
 */

export const DASH = "–"

export const fmt = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined
    ? DASH
    : digits
      ? new Intl.NumberFormat("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v)
      : formatNumber(Math.round(v))

export const pct = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? DASH : `${fmt(v, digits)}%`)

export const pos = (v: number | null | undefined) =>
  v === null || v === undefined ? DASH : `#${fmt(v, Number.isInteger(v) ? 0 : 1)}`

export const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`

const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
export const dayLabel = (iso: string) => shortDay.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`))

/** A change against an earlier value: `good` is null for no change. Text carries the sign. */
export type Delta = { text: string; good: boolean | null; up: boolean | null }

export function change(
  now: number | null | undefined,
  before: number | null | undefined,
  opts: { better?: "up" | "down"; unit?: string; digits?: number; label?: string } = {},
): Delta | null {
  if (now === null || now === undefined || before === null || before === undefined) return null
  const { better = "up", unit = "", digits = 0, label } = opts
  const diff = Math.round((now - before) * 10 ** digits) / 10 ** digits
  const tail = label ? ` ${label}` : ""
  if (diff === 0) return { text: `No change${tail}`, good: null, up: null }
  return {
    text: `${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff), digits)}${unit}${tail}`,
    good: better === "up" ? diff > 0 : diff < 0,
    up: diff > 0,
  }
}

export type Figure = { key: string; label: string; value: string; delta?: Delta | null; note?: string | null }

const VS = "vs last month"
const MONTH = "this month"

/** The client sees only sections that aren't hidden and have data or "nothing this month". */
export function sectionState(data: ReportData, key: SectionKey): { state: SectionState; note?: string | null } {
  if (key === "summary") return { state: "ok" }
  // Rankings: shown when the home location or any other one has checks this month.
  if (key === "rankings" && data.rankings.state !== "ok" && data.rankings.markets?.some((m) => m.state === "ok"))
    return { state: "ok" }
  return data[key]
}

export function visibleSections(data: ReportData, hidden: SectionKey[], mode: "team" | "client") {
  return SECTION_KEYS.filter((key) => {
    if (mode === "team") return true
    if (hidden.includes(key)) return false
    const { state } = sectionState(data, key)
    return state === "ok" || state === "no_data"
  })
}

/** What the client reads when a section has nothing this month. */
export const CLIENT_EMPTY: Record<Exclude<SectionKey, "summary">, string> = {
  rankings: "Keyword tracking starts next month.",
  gbp: "Google Business Profile results will appear here once it's connected.",
  ai: "AI answer tracking starts soon.",
  traffic: "Search traffic will appear here once Search Console is connected.",
  backlinks: "No new backlinks this month.",
  content: "No new articles this month.",
  social: "No posts this month.",
  reviews: "No new reviews this month.",
  work: "Nothing to show this month.",
  next: "Next month's plan is on its way.",
}

const top10 = (b?: { bands: { top3: number; top10: number } } | null) => (b ? b.bands.top3 + b.bands.top10 : null)

export function summaryFigures(d: ReportData): Figure[] {
  const out: Figure[] = []
  const g = d.rankings.state === "ok" ? d.rankings.engines.google : undefined
  if (g?.end) {
    out.push({ key: "top10", label: "Keywords in Google's top 10", value: fmt(top10(g.end)), delta: change(top10(g.end), top10(g.start), { label: MONTH }) })
  }
  const maps = d.rankings.state === "ok" ? d.rankings.engines.google_maps?.end : null
  if (maps) out.push({ key: "maps", label: "In the map pack (top 3)", value: fmt(maps.bands.top3) })
  if (d.gbp.state === "ok" && d.gbp.current) {
    const c = d.gbp.current
    const p = d.gbp.previous
    out.push({ key: "views", label: "Business Profile views", value: fmt(c.viewsSearch + c.viewsMaps), delta: p ? change(c.viewsSearch + c.viewsMaps, p.viewsSearch + p.viewsMaps, { label: VS }) : null })
    out.push({ key: "calls", label: "Calls from Google", value: fmt(c.calls), delta: change(c.calls, p?.calls, { label: VS }) })
  }
  if (d.traffic.state === "ok" && d.traffic.current) {
    out.push({ key: "clicks", label: "Clicks from Google search", value: fmt(d.traffic.current.clicks), delta: change(d.traffic.current.clicks, d.traffic.previous?.clicks, { label: VS }) })
  }
  if (d.ai.state === "ok") {
    out.push({ key: "ai", label: "Seen in AI answers", value: pct(d.ai.visibility), delta: change(d.ai.visibility, d.ai.prevVisibility, { unit: " pts", label: VS }) })
  }
  if (d.backlinks.state === "ok") {
    out.push({ key: "links", label: "Backlinks live", value: fmt(d.backlinks.live), note: d.backlinks.target ? `Target ${fmt(d.backlinks.target)}` : null })
  }
  if (d.reviews.state === "ok") {
    out.push({ key: "reviews", label: "New reviews", value: fmt(d.reviews.newReviews), note: d.reviews.ratingEnd !== null ? `Rating ${fmt(d.reviews.ratingEnd, 1)} of 5` : null })
  }
  if (d.content.state === "ok") out.push({ key: "articles", label: "Articles published", value: fmt(d.content.articles.length) })
  return out.slice(0, 8)
}

export function rankingFigures(r: RankingsBlock): Figure[] {
  const g = r.engines.google
  return [
    { key: "tracked", label: "Keywords tracked", value: fmt(r.tracked) },
    { key: "top3", label: "Google top 3", value: fmt(g?.end?.bands.top3), delta: change(g?.end?.bands.top3, g?.start?.bands.top3, { label: MONTH }) },
    { key: "top10", label: "Google top 10", value: fmt(top10(g?.end)), delta: change(top10(g?.end), top10(g?.start), { label: MONTH }) },
    { key: "avg", label: "Average Google position", value: pos(g?.end?.avgPosition), delta: change(g?.end?.avgPosition, g?.start?.avgPosition, { better: "down", digits: 1, label: MONTH }) },
  ]
}

/** The band bars: Google at the start and end, Bing and Maps at the end. */
export function rankingBars(r: RankingsBlock, monthName: string) {
  const e = r.engines
  return [
    e.google?.start && { label: `Google, start of ${monthName}`, s: e.google.start },
    e.google?.end && { label: `Google, end of ${monthName}`, s: e.google.end },
    e.bing?.end && { label: "Bing, end of the month", s: e.bing.end },
    e.google_maps?.end && { label: "Google Maps, end of the month", s: e.google_maps.end },
  ].filter((b): b is { label: string; s: NonNullable<NonNullable<typeof e.google>["end"]> } => Boolean(b))
}

export const BANDS = [
  { key: "top3", label: "1–3" },
  { key: "top10", label: "4–10" },
  { key: "top20", label: "11–20" },
  { key: "top50", label: "21–50" },
  { key: "top100", label: "51–100" },
  { key: "notRanked", label: "Not in the top 100" },
] as const

export function gbpFigures(d: ReportData): Figure[] {
  const s = d.gbp
  const c = s.current
  const p = s.previous
  const posts = { key: "posts", label: "Google posts", value: fmt(s.posts) }
  if (!c) return [posts]
  return [
    { key: "search", label: "Views on Google Search", value: fmt(c.viewsSearch), delta: change(c.viewsSearch, p?.viewsSearch, { label: VS }) },
    { key: "maps", label: "Views on Google Maps", value: fmt(c.viewsMaps), delta: change(c.viewsMaps, p?.viewsMaps, { label: VS }) },
    { key: "calls", label: "Calls", value: fmt(c.calls), delta: change(c.calls, p?.calls, { label: VS }) },
    { key: "web", label: "Website clicks", value: fmt(c.websiteClicks), delta: change(c.websiteClicks, p?.websiteClicks, { label: VS }) },
    { key: "dir", label: "Direction requests", value: fmt(c.directions), delta: change(c.directions, p?.directions, { label: VS }) },
    posts,
  ]
}

export function aiFigures(d: ReportData): Figure[] {
  const s = d.ai
  return [
    { key: "vis", label: "Seen in AI answers", value: pct(s.visibility), delta: change(s.visibility, s.prevVisibility, { unit: " pts", label: VS }) },
    { key: "answers", label: "AI answers checked", value: fmt(s.answers) },
    { key: "pos", label: "Average place when named", value: pos(s.position) },
    { key: "fixes", label: "Improvements made", value: fmt(s.fixes.length) },
  ]
}

export function trafficFigures(d: ReportData): Figure[] {
  const c = d.traffic.current
  const p = d.traffic.previous
  if (!c) return []
  return [
    { key: "clicks", label: "Clicks from Google", value: fmt(c.clicks), delta: change(c.clicks, p?.clicks, { label: VS }) },
    { key: "imp", label: "Times shown in Google", value: fmt(c.impressions), delta: change(c.impressions, p?.impressions, { label: VS }) },
    { key: "ctr", label: "Click rate", value: pct(c.ctr, 1), delta: change(c.ctr, p?.ctr, { unit: " pts", digits: 1, label: VS }) },
    { key: "pos", label: "Average position", value: pos(c.position), delta: change(c.position, p?.position, { better: "down", digits: 1, label: VS }) },
  ]
}

export function backlinkFigures(d: ReportData): Figure[] {
  const s = d.backlinks
  return [
    {
      key: "live",
      label: "Went live this month",
      value: fmt(s.live),
      note:
        [s.target && `Target ${fmt(s.target)}`, s.weekly && `${fmt(s.weekly.live)} weekly, ${fmt(s.weekly.oneTime)} one-time`]
          .filter(Boolean)
          .join(" · ") || null,
    },
    { key: "sub", label: "Submitted, waiting to go live", value: fmt(s.submitted) },
    { key: "total", label: "Live in total", value: fmt(s.totalLive) },
  ]
}

export function reviewFigures(d: ReportData): Figure[] {
  const s = d.reviews
  const repliedPct = s.newReviews ? Math.round((100 * s.replied) / s.newReviews) : null
  return [
    { key: "new", label: "New reviews", value: fmt(s.newReviews), note: s.newAverage !== null ? `Average ${fmt(s.newAverage, 1)} of 5` : null },
    { key: "rating", label: "Google rating", value: s.ratingEnd !== null ? `${fmt(s.ratingEnd, 1)} of 5` : DASH, delta: change(s.ratingEnd, s.ratingStart, { digits: 1, label: MONTH }) },
    { key: "total", label: "Reviews in total", value: fmt(s.total) },
    { key: "replied", label: "New reviews answered", value: pct(repliedPct) },
    { key: "sent", label: "Review requests sent", value: fmt(s.requestsSent), note: s.requestsSent ? `${fmt(s.requestsOpened)} opened` : null },
    { key: "rated", label: "Customers who rated us", value: fmt(s.requestsRated), note: s.googleClicks ? `${fmt(s.googleClicks)} went on to Google` : null },
    { key: "fb", label: "Private feedback", value: fmt(s.feedback), note: s.feedback ? `${fmt(s.feedbackHandled)} handled` : null },
  ]
}

/** "sc-domain:example.com" or "https://www.example.com/" → "example.com". */
export const siteLabel = (site: string) =>
  site.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "")

/**
 * The keyword table, split the way the client reads it (keyword-roles plan, D3): "Your service
 * pages" and "Your articles" once any keyword is an article keyword; one "Keywords" table before.
 */
export function keywordGroups(rows: RankKeywordRow[]): { title: string; note?: string; rows: RankKeywordRow[] }[] {
  if (!rows.length) return []
  const articles = rows.filter((r) => r.kind === "article")
  if (!articles.length) return [{ title: "Keywords", rows }]
  const pages = rows.filter((r) => r.kind !== "article")
  return [
    ...(pages.length ? [{ title: "Your service pages", note: "Searches by people looking for the business", rows: pages }] : []),
    { title: "Your articles", note: "Questions your blog articles answer", rows: articles },
  ]
}
