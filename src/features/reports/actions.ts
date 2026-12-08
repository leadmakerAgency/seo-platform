"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission, type CurrentMember } from "@/lib/auth"
import { hasReportEmail } from "@/lib/env.server"
import { requestOrigin } from "@/lib/origin"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { writeNarrative } from "./ai"
import { startReportSoon } from "./process"
import { toReportData } from "./queries"
import { hiddenSchema, requestSchema, saveNarrativeSchema, sendSchema } from "./schemas"
import { sendReportSoon, type StartedSend } from "./send"
import type { ReportNarrative } from "./types"

/**
 * Monthly report actions (docs/plans/monthly-report/04-page.md). Every write goes through a
 * security-definer RPC that checks the role (admin or manager) and the client again.
 */

type Guard = { member: CurrentMember } | { error: string }

async function guard(): Promise<Guard> {
  try {
    return { member: await requirePermission("reports.manage") }
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message }
    throw error
  }
}

/** Messages the database raises on purpose are written for people; others get the fallback. */
function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (["P0001", "P0002", "42501", "22023", "55P03"].includes(error?.code ?? "") && error?.message)
    return error.message
  return fallback
}

/** Make report / Refresh data: queue it, then make it straight after the response. */
export async function requestReport(input: unknown): Promise<ActionResult<{ id: string }>> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Pick a month." }
  if (!hasSupabaseSecretKey()) {
    return { ok: false, error: "The server isn't fully set up (SUPABASE_SECRET_KEY). An admin can add it." }
  }

  const supabase = await createSupabaseServerClient()
  const { data: id, error } = await supabase.rpc("request_report", {
    p_client_id: parsed.data.clientId,
    p_month: parsed.data.month,
  })
  if (error || !id) {
    if (error) console.error("[reports] request failed", error)
    return { ok: false, error: dbError(error, "The report couldn't be started. Try again.") }
  }
  startReportSoon(id)
  refresh()
  return { ok: true, data: { id } }
}

/** Shows or hides one section in what the client gets (the summary always stays). */
export async function setSectionHidden(input: unknown): Promise<ActionResult> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  const parsed = hiddenSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Unknown report section." }

  const supabase = await createSupabaseServerClient()
  const { data: row, error: readError } = await supabase
    .from("client_reports")
    .select("hidden_sections")
    .eq("id", parsed.data.id)
    .maybeSingle()
  if (readError || !row) return { ok: false, error: "Report not found." }
  const next = new Set(row.hidden_sections)
  if (parsed.data.hidden) next.add(parsed.data.section)
  else next.delete(parsed.data.section)

  const { error } = await supabase.rpc("report_set_hidden", { p_id: parsed.data.id, p_sections: [...next] })
  if (error) {
    console.error("[reports] hide failed", error)
    return { ok: false, error: dbError(error, "The section couldn't be changed. Try again.") }
  }
  refresh()
  return { ok: true }
}

/** Saves the team's version of the summary, lists and next month's plan. */
export async function saveNarrative(input: unknown): Promise<ActionResult> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  const parsed = saveNarrativeSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Some of the text is too long. Shorten it and save again." }
  const n = parsed.data.narrative
  const narrative: ReportNarrative = {
    summary: n.summary,
    went_well: n.went_well.filter(Boolean),
    watching: n.watching.filter(Boolean),
    next_month: n.next_month.filter((a) => a.area || a.text).map((a) => ({ area: a.area || "Plan", text: a.text })),
  }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("report_save_narrative", { p_id: parsed.data.id, p: narrative as unknown as Json })
  if (error) {
    console.error("[reports] save text failed", error)
    return { ok: false, error: dbError(error, "The text couldn't be saved. Try again.") }
  }
  refresh()
  return { ok: true }
}

/**
 * Rewrite with Claude: writes the text again from the report's frozen numbers and saves it in
 * place of the current text (it then counts as the team's text, so a refresh keeps it).
 */
export async function rewriteNarrative(id: unknown): Promise<ActionResult> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Report not found." }
  if (!hasSupabaseSecretKey()) {
    return { ok: false, error: "The server isn't fully set up (SUPABASE_SECRET_KEY). An admin can add it." }
  }

  const supabase = await createSupabaseServerClient()
  const { data: row } = await supabase
    .from("client_reports")
    .select("id, client_id, status, data, data_version")
    .eq("id", id)
    .maybeSingle()
  if (!row) return { ok: false, error: "Report not found." }
  if (row.status !== "draft") return { ok: false, error: "Only a draft report can be rewritten. Reopen it first." }
  const data = toReportData(row.data, row.data_version)
  if (!data) return { ok: false, error: "Refresh the report's numbers first." }

  const result = await writeNarrative(createSupabaseAdminClient(), row.client_id, row.id, data)
  if (!result.ok) return { ok: false, error: result.error }
  const { error } = await supabase.rpc("report_save_narrative", { p_id: row.id, p: result.narrative as unknown as Json })
  if (error) {
    console.error("[reports] save rewrite failed", error)
    return { ok: false, error: dbError(error, "Claude wrote the text, but it couldn't be saved. Try again.") }
  }
  refresh()
  return { ok: true }
}

const isId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)

/** Approve: the report is final (the PDF loses its DRAFT mark) and can be sent. */
export async function approveReport(id: unknown): Promise<ActionResult> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  if (!isId(id)) return { ok: false, error: "Report not found." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("report_approve", { p_id: id })
  if (error) {
    console.error("[reports] approve failed", error)
    return { ok: false, error: dbError(error, "The report couldn't be approved. Try again.") }
  }
  refresh()
  return { ok: true }
}

/** Reopen: back to a draft to change it. The client's old link stops working. */
export async function reopenReport(id: unknown): Promise<ActionResult> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  if (!isId(id)) return { ok: false, error: "Report not found." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("report_reopen", { p_id: id })
  if (error) {
    console.error("[reports] reopen failed", error)
    return { ok: false, error: dbError(error, "The report couldn't be reopened. Try again.") }
  }
  refresh()
  return { ok: true }
}

/**
 * Send: saves who it goes to, claims the send (report_start_send lets only one through), then
 * renders, stores and emails the PDF straight after the response (send.ts).
 */
export async function sendReport(input: unknown): Promise<ActionResult> {
  const g = await guard()
  if ("error" in g) return { ok: false, error: g.error }
  const parsed = sendSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the email addresses." }
  if (!hasReportEmail()) {
    return { ok: false, error: "Email isn't set up on the server (SENDGRID_API_KEY and REPORTS_EMAIL_FROM). An admin can add them." }
  }
  if (!hasSupabaseSecretKey()) {
    return { ok: false, error: "The server isn't fully set up (SUPABASE_SECRET_KEY). An admin can add it." }
  }

  const supabase = await createSupabaseServerClient()
  const { id, to, cc, message } = parsed.data
  const { error: saveError } = await supabase.rpc("report_set_delivery", { p_id: id, p_to: to, p_cc: cc, p_message: message })
  if (saveError) {
    console.error("[reports] save delivery failed", saveError)
    return { ok: false, error: dbError(saveError, "The addresses couldn't be saved. Try again.") }
  }
  const { data: started, error } = await supabase.rpc("report_start_send", { p_id: id })
  if (error || !started) {
    if (error) console.error("[reports] start send failed", error)
    return { ok: false, error: dbError(error, "The report couldn't be sent. Try again.") }
  }
  sendReportSoon(started as unknown as StartedSend, await requestOrigin())
  refresh()
  return { ok: true }
}
