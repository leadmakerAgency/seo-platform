import "server-only"

import { addMonths } from "@/lib/dates"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { EMPTY_NARRATIVE, REPORT_DATA_VERSION, SECTION_KEYS, type ReportData, type ReportNarrative, type ReportStatus, type SectionKey } from "./types"

/** What the Monthly report page reads (RLS: admins, managers and viewers on clients they see). */

const nameOf = (m: { full_name: string; email: string } | null | undefined) =>
  m ? m.full_name || m.email.split("@")[0] : null

export type TeamReport = {
  id: string
  month: string
  status: ReportStatus
  /** Null until the first run finished, or when it was made by an older version. */
  data: ReportData | null
  dataAt: string | null
  narrative: ReportNarrative
  narrativeSource: "ai" | "team" | null
  narrativeAt: string | null
  narrativeBy: string | null
  aiError: string | null
  hidden: SectionKey[]
  recipients: string[]
  cc: string[]
  message: string | null
  genError: string | null
  requestedAt: string
  claimedAt: string | null
  approvedAt: string | null
  approvedBy: string | null
  sentAt: string | null
  sentBy: string | null
  sentTo: string[]
  sendError: string | null
  sendingAt: string | null
  viewToken: string | null
  viewedAt: string | null
}

export function toNarrative(value: unknown): ReportNarrative {
  if (!value || typeof value !== "object") return EMPTY_NARRATIVE
  const v = value as Partial<ReportNarrative>
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : [])
  return {
    summary: typeof v.summary === "string" ? v.summary : "",
    went_well: list(v.went_well),
    watching: list(v.watching),
    next_month: Array.isArray(v.next_month)
      ? v.next_month
          .filter((a): a is { area: string; text: string } => !!a && typeof a.area === "string" && typeof a.text === "string")
          .map((a) => ({ area: a.area, text: a.text }))
      : [],
  }
}

export function toHidden(value: string[] | null | undefined): SectionKey[] {
  return (value ?? []).filter((s): s is SectionKey => (SECTION_KEYS as readonly string[]).includes(s))
}

export function toReportData(value: unknown, version: number | null): ReportData | null {
  if (!value || typeof value !== "object" || version !== REPORT_DATA_VERSION) return null
  return value as ReportData
}

const SELECT = `id, month, status, data, data_version, data_at, narrative, narrative_source, narrative_at,
  ai_error, hidden_sections, recipients, cc, message, gen_error, requested_at, claimed_at,
  approved_at, sent_at, sent_to, send_error, sending_at, view_token, viewed_at,
  narrator:team_members!client_reports_narrative_by_fkey(full_name, email),
  approver:team_members!client_reports_approved_by_fkey(full_name, email),
  sender:team_members!client_reports_sent_by_fkey(full_name, email)`

export async function getReport(clientId: string, month: string): Promise<TeamReport | null> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("client_reports")
    .select(SELECT)
    .eq("client_id", clientId)
    .eq("month", month)
    .maybeSingle()
  if (error) throw new Error(`Could not load the report: ${error.message}`)
  if (!data) return null
  return {
    id: data.id,
    month: data.month,
    status: data.status,
    data: toReportData(data.data, data.data_version),
    dataAt: data.data_at,
    narrative: toNarrative(data.narrative),
    narrativeSource: data.narrative_source === "ai" || data.narrative_source === "team" ? data.narrative_source : null,
    narrativeAt: data.narrative_at,
    narrativeBy: nameOf(data.narrator),
    aiError: data.ai_error,
    hidden: toHidden(data.hidden_sections),
    recipients: data.recipients,
    cc: data.cc,
    message: data.message,
    genError: data.gen_error,
    requestedAt: data.requested_at,
    claimedAt: data.claimed_at,
    approvedAt: data.approved_at,
    approvedBy: nameOf(data.approver),
    sentAt: data.sent_at,
    sentBy: nameOf(data.sender),
    sentTo: data.sent_to,
    sendError: data.send_error,
    sendingAt: data.sending_at,
    viewToken: data.view_token,
    viewedAt: data.viewed_at,
  }
}

export type ReportMonth = { month: string; status: ReportStatus | null }

/** Reports start in January 2026 (the table's own limit) or the client's first month. */
const FIRST_REPORT_MONTH = "2026-01-01"

/**
 * The months a report can be made for, newest first (up to 12), each with its report's status,
 * plus the newest month that has a report.
 */
export async function getReportMonths(clientId: string, currentMonth: string) {
  const supabase = await createSupabaseServerClient()
  const oldest = addMonths(currentMonth, -11)
  const [{ data: client }, { data, error }, { data: latest }] = await Promise.all([
    supabase.from("clients").select("started_on").eq("id", clientId).maybeSingle(),
    supabase
      .from("client_reports")
      .select("month, status")
      .eq("client_id", clientId)
      .gte("month", oldest)
      .order("month", { ascending: false }),
    supabase
      .from("client_reports")
      .select("month")
      .eq("client_id", clientId)
      .order("month", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  if (error) throw new Error(`Could not load the reports: ${error.message}`)
  const started = client?.started_on ? `${client.started_on.slice(0, 7)}-01` : FIRST_REPORT_MONTH
  const first = started > FIRST_REPORT_MONTH ? started : FIRST_REPORT_MONTH
  const byMonth = new Map(data.map((r) => [r.month, r.status]))
  const months: ReportMonth[] = []
  for (let m = currentMonth; m >= oldest && m >= first; m = addMonths(m, -1)) {
    months.push({ month: m, status: byMonth.get(m) ?? null })
  }
  return { first, months, latest: latest?.month ?? null }
}

/** Where the client's report email goes by default, and who it replies to. */
export async function getReportContacts(clientId: string) {
  const supabase = await createSupabaseServerClient()
  const [{ data: profile }, { data: client }] = await Promise.all([
    supabase.from("client_business_profiles").select("contact_email").eq("client_id", clientId).maybeSingle(),
    supabase
      .from("clients")
      .select("owner:team_members!clients_owner_id_fkey(full_name, email)")
      .eq("id", clientId)
      .maybeSingle(),
  ])
  return {
    contactEmail: profile?.contact_email ?? null,
    manager: client?.owner ? { name: nameOf(client.owner)!, email: client.owner.email } : null,
  }
}
