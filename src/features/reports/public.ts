import "server-only"

import { createSupabasePublicClient } from "@/lib/supabase/public"
import { toHidden, toNarrative, toReportData } from "./queries"
import type { ReportData, ReportNarrative, SectionKey } from "./types"

/**
 * The client's copy of a report, read with the private link's token (no sign-in). Only an
 * approved or sent report answers; a reopened report's old token returns nothing
 * (report_page_get, migration 0087). The first open after sending is noted as "opened".
 */
export type ClientReport = {
  month: string
  data: ReportData
  narrative: ReportNarrative
  hidden: SectionKey[]
}

export const REPORT_TOKEN = /^[A-Za-z0-9]{22}$/

export async function getClientReport(token: string): Promise<ClientReport | null> {
  if (!REPORT_TOKEN.test(token)) return null
  const { data, error } = await createSupabasePublicClient().rpc("report_page_get", { p_token: token })
  if (error) {
    console.error("[reports] client page read failed", error)
    return null
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null
  const row = data as { month?: string; data?: unknown; data_version?: number; narrative?: unknown; hidden?: unknown }
  const report = toReportData(row.data, row.data_version ?? null)
  if (!report || typeof row.month !== "string") return null
  return { month: row.month, data: report, narrative: toNarrative(row.narrative), hidden: toHidden(Array.isArray(row.hidden) ? row.hidden.filter((s): s is string => typeof s === "string") : []) }
}
