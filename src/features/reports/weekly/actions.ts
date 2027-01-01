"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import { hasReportEmail } from "@/lib/env.server"
import { requestOrigin } from "@/lib/origin"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { sendSchema } from "../schemas"
import { writeNoteSoon, writeWeeklyNote } from "./ai"
import { sendWeeklySoon, type StartedWeeklySend } from "./send"

/**
 * Weekly report actions (plan 13, Phase 10). Every write goes through a security-definer function
 * that checks the role (admin or manager) and the client again.
 */

const NO_KEY = "The server isn't fully set up (SUPABASE_SECRET_KEY). An admin can add it."
const week = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const noteInput = z.object({ id: z.uuid(), note: z.string().trim().min(1, "Write a short note first.").max(1500, "Keep the note under 1,500 characters.") })

async function guard(): Promise<string | null> {
  try {
    await requirePermission("backlinks.weekly_report")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

/** Runs one database function; messages it raises on purpose are written for people. */
async function run<T>(
  call: (db: Awaited<ReturnType<typeof createSupabaseServerClient>>) => PromiseLike<{ data: T; error: { code?: string; message?: string } | null }>,
  fallback: string,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  const { data, error } = await call(await createSupabaseServerClient())
  if (error) {
    console.error("[weekly-report]", fallback, error)
    const meant = ["P0001", "P0002", "42501", "22023", "55P03"].includes(error.code ?? "") && error.message
    return { ok: false, error: meant || fallback }
  }
  refresh()
  return { ok: true, data }
}

const BAD_ID = { ok: false, error: "Report not found." } as const

/** Make the report of a week, or read its links again while it's a draft. */
export async function makeWeeklyReport(clientId: string, weekStart: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(clientId).success || !week.safeParse(weekStart).success) return { ok: false, error: "Pick a week." }
  const r = await run(
    (db) => db.rpc("make_weekly_report", { p_client_id: clientId, p_week: weekStart }),
    "The report couldn't be made. Try again.",
  )
  if (!r.ok) return r
  if (r.data) writeNoteSoon(r.data)
  return { ok: true }
}

export async function saveWeeklyNote(input: unknown): Promise<ActionResult> {
  const parsed = noteInput.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the note." }
  const { id, note } = parsed.data
  const r = await run((db) => db.rpc("weekly_report_save_note", { p_id: id, p_note: note }), "The note couldn't be saved. Try again.")
  return r.ok ? { ok: true } : r
}

/** Claude writes the note again and it replaces the current one (it then counts as the team's). */
export async function rewriteWeeklyNote(id: string): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!z.uuid().safeParse(id).success) return BAD_ID
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_KEY }
  const supabase = await createSupabaseServerClient()
  const { data: row } = await supabase
    .from("backlink_weekly_reports")
    .select("id, client_id, week_start, status, rows")
    .eq("id", id)
    .maybeSingle()
  if (!row) return BAD_ID
  if (row.status !== "draft") return { ok: false, error: "Only a draft report can be edited. Reopen it first." }
  const written = await writeWeeklyNote(createSupabaseAdminClient(), row)
  if (!written.ok) return written
  return saveWeeklyNote({ id, note: written.note })
}

export async function approveWeeklyReport(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return BAD_ID
  const r = await run((db) => db.rpc("weekly_report_approve", { p_id: id }), "The report couldn't be approved. Try again.")
  return r.ok ? { ok: true } : r
}

export async function reopenWeeklyReport(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return BAD_ID
  const r = await run((db) => db.rpc("weekly_report_reopen", { p_id: id }), "The report couldn't be reopened. Try again.")
  return r.ok ? { ok: true } : r
}

/** "Send weekly reports to this client." While it's off, a report only goes to people on the team. */
export async function switchWeeklyReport(clientId: string, on: boolean): Promise<ActionResult> {
  if (!z.uuid().safeParse(clientId).success || typeof on !== "boolean") return { ok: false, error: "Client not found." }
  const r = await run((db) => db.rpc("set_weekly_report_on", { p_client_id: clientId, p_on: on }), "That couldn't be saved. Try again.")
  return r.ok ? { ok: true } : r
}

/** Saves who it goes to, claims the send (only one gets through), then emails it after the response. */
export async function sendWeeklyReport(input: unknown): Promise<ActionResult> {
  const parsed = sendSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the email addresses." }
  if (!hasReportEmail())
    return { ok: false, error: "Email isn't set up on the server (SENDGRID_API_KEY and REPORTS_EMAIL_FROM). An admin can add them." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_KEY }
  const { id, to, cc, message } = parsed.data
  const origin = await requestOrigin()
  const r = await run(
    (db) => db.rpc("weekly_report_start_send", { p_id: id, p_to: to, p_cc: cc, p_message: message }),
    "The report couldn't be sent. Try again.",
  )
  if (!r.ok) return r
  sendWeeklySoon(r.data as unknown as StartedWeeklySend, origin)
  return { ok: true }
}
