import "server-only"

import { renderToBuffer } from "@react-pdf/renderer"
import { createElement } from "react"

import type { ReportData, ReportNarrative, SectionKey } from "../types"
import { ReportPdf } from "./document"
import { registerFonts } from "./theme"

/** Renders the report to PDF bytes. `draft` adds the DRAFT watermark (not yet approved). */
export async function renderReportPdf(input: {
  data: ReportData
  narrative: ReportNarrative
  hidden: SectionKey[]
  draft: boolean
}): Promise<Buffer> {
  registerFonts()
  return renderToBuffer(createElement(ReportPdf, input) as Parameters<typeof renderToBuffer>[0])
}

/** "acme-plumbing-2026-11-seo-report.pdf" */
export function reportFileName(clientName: string, month: string) {
  const slug = clientName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return `${slug || "client"}-${month.slice(0, 7)}-seo-report.pdf`
}
