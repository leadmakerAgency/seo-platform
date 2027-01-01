import "server-only"

import { createSupabasePublicClient } from "@/lib/supabase/public"
import { toRows, type WeeklyReportData } from "./data"

/**
 * The client's copy, read with the private link's token (no sign-in). Only an approved or sent
 * report answers; a reopened report's old link returns nothing (weekly_report_page_get, 0139).
 */
export async function getClientWeeklyReport(token: string): Promise<WeeklyReportData | null> {
  if (!/^[A-Za-z0-9]{22}$/.test(token)) return null
  const { data, error } = await createSupabasePublicClient().rpc("weekly_report_page_get", { p_token: token })
  if (error) {
    console.error("[weekly-report] client page read failed", error)
    return null
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null
  if (typeof data.client !== "string" || typeof data.week !== "string") return null
  return {
    client: data.client,
    website: typeof data.website === "string" ? data.website : null,
    week: data.week,
    note: typeof data.note === "string" ? data.note : null,
    rows: toRows(data.rows),
  }
}
