import { linkHeader, SHEET_KEYS, SHEET_LABELS, sheetTitle, type ReportLink, type SheetKey } from "@/features/backlinks/links/sheet"
import { LINK_LABELS, type LinkState } from "@/features/backlinks/links/check-view"
import type { XlsxSheet } from "@/features/backlinks/links/xlsx"
import { weekLabel } from "@/features/backlinks/links/week"
import { addDays } from "@/lib/dates"

/**
 * The client's weekly work report (plan 13, Phase 10): the week's links, frozen when the report is
 * made, in the shape of the client's own sheet. The page, the PDF and the Excel file all draw from
 * here. Pure.
 */

export type WeeklyRow = {
  id: string
  sheet: SheetKey
  site: string
  url: string
  liveOn: string
  link: LinkState | null
}

/** What the client sees. */
export type WeeklyReportData = {
  client: string
  website: string | null
  week: string
  note: string | null
  rows: WeeklyRow[]
}

export type WeeklyStatus = "draft" | "approved" | "sending" | "sent"

/** The frozen rows as the database keeps them; anything that isn't a link is left out. */
export function toRows(value: unknown): WeeklyRow[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((v) => {
    if (!v || typeof v !== "object") return []
    const r = v as Record<string, unknown>
    const text = (x: unknown) => (typeof x === "string" ? x : "")
    if (!/^https?:\/\//i.test(text(r.url)) || !(SHEET_KEYS as readonly string[]).includes(text(r.sheet))) return []
    return [
      {
        id: text(r.id),
        sheet: r.sheet as SheetKey,
        site: text(r.site) || "Website",
        url: text(r.url),
        liveOn: text(r.live_on),
        link: (text(r.link) || null) as LinkState | null,
      },
    ]
  })
}

/** One section per type that has links, in the sheet's order. */
export const byType = (rows: WeeklyRow[]) =>
  SHEET_KEYS.map((sheet) => ({
    sheet,
    label: SHEET_LABELS[sheet],
    header: linkHeader(sheet),
    rows: rows.filter((r) => r.sheet === sheet),
  })).filter((s) => s.rows.length > 0)

/** The kind of link in small text; nothing when the checker hasn't seen one. */
export const linkKind = (r: WeeklyRow) => (r.link ? (LINK_LABELS[r.link] ?? null) : null)

export const countLinks = (n: number) => `${n} ${n === 1 ? "link" : "links"}`

/** "Nov 9 – 15, 2026" style: the week with its year. */
export const weekDates = (week: string) => `${weekLabel(week)}, ${addDays(week, 6).slice(0, 4)}`

/** The Excel file: one tab per type, S.No / Website / Live Link. */
export const weeklySheets = (rows: WeeklyRow[], site: string): XlsxSheet[] =>
  byType(rows).map((s) => ({
    name: s.label,
    title: sheetTitle(s.sheet, site),
    columns: [
      { header: "S.No", width: 8 },
      { header: "Website", width: 32 },
      { header: s.header, width: 80, link: true },
    ],
    rows: s.rows.map((r, i) => [i + 1, r.site, r.url]),
  }))

/** "acme-plumbing-weekly-work-report-2026-11-09" */
export function weeklyFileName(client: string, week: string) {
  const slug = client
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return `${slug || "client"}-weekly-work-report-${week}`
}

/** The same rule as private.weekly_report_rows: live links that count as our work. */
export const reportable = (links: ReportLink[]) => links.filter((l) => l.counted && !l.gone && l.url)

/** How the week changed since the report read it. */
export function changes(rows: WeeklyRow[], links: ReportLink[]): { added: number; removed: number } {
  const now = new Set(reportable(links).map((l) => l.id))
  const then = new Set(rows.map((r) => r.id))
  return {
    added: [...now].filter((id) => !then.has(id)).length,
    removed: [...then].filter((id) => !now.has(id)).length,
  }
}
