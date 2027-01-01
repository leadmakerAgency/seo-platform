import { toCsv } from "@/lib/csv"
import { addDays, addMonths, daysInMonth, formatMonth, monthOf, parseMonth } from "@/lib/dates"
import { checkView, type CheckedLink } from "./check-view"
import { POST_TYPE_LABELS, type PostType } from "./constants"
import { weekFrom, weekLabel, weekStart } from "./week"
import type { XlsxSheet } from "./xlsx"

/**
 * The Link report (plan 13, 4.3): every live link of a client in the shape of the client's own
 * weekly sheet. One section per type, with a title bar and S.No / Website / Live Link. Pure.
 */

/** One-time listings live beside the post types; they come from Manual Search. */
export type SheetKey = PostType | "listing"
export const SHEET_KEYS = [...(Object.keys(POST_TYPE_LABELS) as PostType[]), "listing"] as const satisfies readonly SheetKey[]
export const SHEET_LABELS: Record<SheetKey, string> = { ...POST_TYPE_LABELS, listing: "Listings" }
/** The five tabs of the client's sheet; always shown, also when empty. */
export const CLIENT_SHEETS: readonly SheetKey[] = [
  "blog_submission",
  "blog_sharing",
  "image_sharing",
  "profile_creation",
  "qa_submission",
]

export type ReportLink = CheckedLink & {
  /** post: a weekly or pasted link. listing: a one-time listing, changed in Manual Search. */
  source: "post" | "listing"
  id: string
  sheet: SheetKey
  siteName: string
  title: string | null
  url: string
  liveOn: string
  targetUrl: string | null
  madeBy: "team" | "vendor"
  /** One unit of the month's delivered backlinks. */
  counted: boolean
  /** From the client's own site, or said by a person; null when nobody did. */
  onTopic: boolean | null
  /** On one of the client's weekly sites, which gives its name and relevance. */
  ownSite: boolean
  who: string | null
  /** How long the post took, when someone wrote it down. */
  minutes: number | null
}

export const linkHeader = (sheet: SheetKey) => (sheet === "profile_creation" ? "Approved Links" : "Live Link")
export const sheetTitle = (sheet: SheetKey, site: string) => `${SHEET_LABELS[sheet]} Report for ${site}`

export const relevanceText = (onTopic: boolean | null) => (onTopic === null ? "" : onTopic ? "On topic" : "General site")
export const MADE_BY_LABELS = { team: "Our team", vendor: "Outside company" } as const

/** The Check column as text, for the files. */
export function checkText(r: ReportLink): string {
  const v = checkView(r)
  return v.hidden ? `${v.label}, hidden from Google` : v.label
}

/** The sections that have links, in the sheet's order. Links that are gone come last in each. */
export function bySheet(rows: ReportLink[]): { sheet: SheetKey; rows: ReportLink[] }[] {
  return SHEET_KEYS.map((sheet) => {
    const own = rows.filter((r) => r.sheet === sheet)
    return { sheet, rows: [...own.filter((r) => !r.gone), ...own.filter((r) => r.gone)] }
  }).filter((s) => s.rows.length > 0)
}

/** Where a list of links that was just saved can be seen: their own week, or everything. */
export function periodFor(days: string[], today: string): string {
  const weeks = new Set(days.map(weekStart))
  return weeks.size === 1 ? weekQuery(days[0], today) : "&view=all"
}

// ---------------------------------------------------------------------------
// The period
// ---------------------------------------------------------------------------

export const VIEWS = ["week", "month", "all"] as const
export type ReportView = (typeof VIEWS)[number]

export type Period = {
  view: ReportView
  from: string
  to: string
  label: string
  /** Query strings for the steps beside the label; null at the edges. */
  prev: string | null
  next: string | null
  /** False when another week or month is shown. */
  current: boolean
}

const year = (iso: string, today: string) => (iso.slice(0, 4) === today.slice(0, 4) ? "" : `, ${iso.slice(0, 4)}`)
export const weekQuery = (day: string, today: string) =>
  weekStart(day) === weekStart(today) ? "" : `&week=${weekStart(day)}`

/** ?view= with ?week= or ?month=; this week when nothing (or nonsense) is asked. Never in the future. */
export function periodOf(q: { view?: string; week?: string; month?: string }, today: string): Period {
  if (q.view === "all") return { view: "all", from: "2000-01-01", to: today, label: "All time", prev: null, next: null, current: true }
  if (q.view === "month") {
    const now = monthOf(today)
    const month = parseMonth(q.month, now) ?? now
    const query = (m: string) => `&view=month${m === now ? "" : `&month=${m.slice(0, 7)}`}`
    return {
      view: "month",
      from: month,
      to: addDays(month, daysInMonth(month) - 1),
      label: formatMonth(month, true),
      prev: query(addMonths(month, -1)),
      next: month < now ? query(addMonths(month, 1)) : null,
      current: month === now,
    }
  }
  const now = weekStart(today)
  const asked = weekFrom(q.week, today)
  const monday = asked > now ? now : asked
  return {
    view: "week",
    from: monday,
    to: addDays(monday, 6),
    label: `Week of ${weekLabel(monday)}${year(addDays(monday, 6), today)}`,
    prev: weekQuery(addDays(monday, -7), today),
    next: monday < now ? weekQuery(addDays(monday, 7), today) : null,
    current: monday === now,
  }
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** One tab per type, like the client's sheet. Links that are gone stay out of it. */
export function excelSheets(rows: ReportLink[], site: string, more: boolean): XlsxSheet[] {
  return bySheet(rows.filter((r) => !r.gone)).map(({ sheet, rows: list }) => ({
    name: SHEET_LABELS[sheet],
    title: sheetTitle(sheet, site),
    columns: [
      { header: "S.No", width: 8 },
      { header: "Website", width: 32 },
      { header: linkHeader(sheet), width: 80, link: true },
      ...(more
        ? [
            { header: "Date", width: 13 },
            { header: "Page linked to", width: 50, link: true },
            { header: "Who", width: 22 },
            { header: "Relevance", width: 14 },
            { header: "Minutes", width: 10 },
            { header: "Check", width: 34 },
          ]
        : []),
    ],
    rows: list.map((r, i) => [
      i + 1,
      r.siteName,
      r.url,
      ...(more ? [r.liveOn, r.targetUrl ?? "", r.who ?? "", relevanceText(r.onTopic), r.minutes ?? "", checkText(r)] : []),
    ]),
  }))
}

/** Everything about each link in one list, also the gone ones. */
export function reportCsv(rows: ReportLink[]): string {
  return toCsv(
    ["S.No", "Type", "Website", "Live Link", "Date", "Page linked to", "Who", "Relevance", "Minutes", "Made by", "Status", "Check"],
    bySheet(rows).flatMap(({ sheet, rows: list }) =>
      list.map((r, i) => [
        i + 1,
        SHEET_LABELS[sheet],
        r.siteName,
        r.url,
        r.liveOn,
        r.targetUrl,
        r.who,
        relevanceText(r.onTopic),
        r.minutes,
        MADE_BY_LABELS[r.madeBy],
        r.gone ? "Gone" : "Live",
        checkText(r),
      ]),
    ),
  )
}

/** "Link_Report_dmdskinsciences.com_2026-11-16_to_2026-11-22" */
export function reportFileName(site: string, p: Period, today: string): string {
  const name = site.replace(/[^a-z0-9.-]+/gi, "-").replace(/^[-.]+|[-.]+$/g, "") || "client"
  const dates = p.view === "week" ? `${p.from}_to_${p.to}` : p.view === "month" ? p.from.slice(0, 7) : `all_until_${today}`
  return `Link_Report_${name}_${dates}`
}
