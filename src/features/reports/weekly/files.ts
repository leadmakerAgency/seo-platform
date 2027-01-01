import "server-only"

import { renderToBuffer } from "@react-pdf/renderer"
import { createElement } from "react"

import { hostOf } from "@/features/backlinks/links/paste"
import { writeXlsx } from "@/features/backlinks/links/xlsx"
import { registerFonts } from "../pdf/theme"
import { weeklyFileName, weeklySheets, type WeeklyReportData } from "./data"
import { WeeklyPdf } from "./pdf"

/** The weekly report as files: the PDF (marked DRAFT until it's approved) and the Excel sheet. */

export const FILE_TYPES = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const
export type WeeklyFile = keyof typeof FILE_TYPES

export async function weeklyFile(kind: WeeklyFile, data: WeeklyReportData, draft: boolean): Promise<Buffer> {
  if (kind === "xlsx") return Buffer.from(writeXlsx(weeklySheets(data.rows, hostOf(data.website) ?? data.client)))
  registerFonts()
  return renderToBuffer(createElement(WeeklyPdf, { data, draft }) as Parameters<typeof renderToBuffer>[0])
}

/** The file as a download. Never cached, and never listed by a search engine. */
export async function fileResponse(kind: WeeklyFile, data: WeeklyReportData, draft: boolean): Promise<Response> {
  // An Excel file needs at least one tab.
  if (kind === "xlsx" && data.rows.length === 0) return new Response("There are no links in this report.", { status: 404 })
  try {
    return new Response(new Uint8Array(await weeklyFile(kind, data, draft)), {
      headers: {
        "Content-Type": FILE_TYPES[kind],
        "Content-Disposition": `attachment; filename="${weeklyFileName(data.client, data.week)}.${kind}"`,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    })
  } catch (e) {
    console.error("[weekly-report] file failed", kind, e)
    return new Response("The file couldn't be made. Try again in a minute.", { status: 500 })
  }
}
