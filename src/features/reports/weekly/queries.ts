import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import { toRows, type WeeklyReportData, type WeeklyStatus } from "./data"

/** What the Weekly report page reads (RLS: admins, managers and viewers on clients they see). */

const nameOf = (m: { full_name: string; email: string } | null) => (m ? m.full_name || m.email.split("@")[0] : null)

const SELECT = `id, week_start, status, rows, rows_at, note, note_source, ai_error, recipients, cc, message,
  approved_at, view_token, viewed_at, send_error, sent_at, sent_to,
  writer:team_members!backlink_weekly_reports_note_by_fkey(full_name, email),
  approver:team_members!backlink_weekly_reports_approved_by_fkey(full_name, email),
  sender:team_members!backlink_weekly_reports_sent_by_fkey(full_name, email)`

export async function getWeeklyReport(clientId: string, week: string) {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("backlink_weekly_reports")
    .select(SELECT)
    .eq("client_id", clientId)
    .eq("week_start", week)
    .maybeSingle()
  if (error) throw new Error(`Could not load the weekly report: ${error.message}`)
  if (!data) return null
  return {
    id: data.id,
    week: data.week_start,
    status: data.status as WeeklyStatus,
    rows: toRows(data.rows),
    rowsAt: data.rows_at,
    note: data.note,
    noteByTeam: data.note_source === "team",
    noteBy: nameOf(data.writer),
    aiError: data.ai_error,
    recipients: data.recipients,
    cc: data.cc,
    message: data.message,
    approvedAt: data.approved_at,
    approvedBy: nameOf(data.approver),
    viewToken: data.view_token,
    viewedAt: data.viewed_at,
    sendError: data.send_error,
    sentAt: data.sent_at,
    sentBy: nameOf(data.sender),
    sentTo: data.sent_to,
  }
}
export type WeeklyReport = NonNullable<Awaited<ReturnType<typeof getWeeklyReport>>>

/** The client's newest reports, for the strip of weeks. */
export async function getWeeklyReports(clientId: string): Promise<{ week: string; status: WeeklyStatus }[]> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("backlink_weekly_reports")
    .select("week_start, status")
    .eq("client_id", clientId)
    .order("week_start", { ascending: false })
    .limit(12)
  if (error) throw new Error(`Could not load the weekly reports: ${error.message}`)
  return data.map((r) => ({ week: r.week_start, status: r.status as WeeklyStatus }))
}

/** Every client's report of one week, by client. */
export async function getWeekStatuses(week: string): Promise<Map<string, WeeklyStatus>> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.from("backlink_weekly_reports").select("client_id, status").eq("week_start", week)
  if (error) throw new Error(`Could not load the weekly reports: ${error.message}`)
  return new Map(data.map((r) => [r.client_id, r.status as WeeklyStatus]))
}

/** The name and website the client sees, and whether their reports may be emailed to them. */
export async function getWeeklyClient(clientId: string) {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("clients")
    .select("name, website, weekly_report_on, profile:client_business_profiles(business_name, website)")
    .eq("id", clientId)
    .maybeSingle()
  if (error || !data) throw new Error(`Could not load the client: ${error?.message ?? "not found"}`)
  return {
    name: data.profile?.business_name?.trim() || data.name,
    website: data.profile?.website || data.website,
    sendingOn: data.weekly_report_on,
  }
}

export const reportData = (
  client: { name: string; website: string | null },
  r: Pick<WeeklyReport, "week" | "note" | "rows">,
): WeeklyReportData => ({ client: client.name, website: client.website, week: r.week, note: r.note, rows: r.rows })
