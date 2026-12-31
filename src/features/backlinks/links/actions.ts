"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import type { Permission } from "@/lib/roles"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { REJECT_REASONS, type RejectReason } from "../constants"
import { setupProblem } from "../setup"
import { displayHost, siteKeyOf } from "../site-key"
import { WEEKLY_POST_TYPES, type SearchMode } from "./constants"
import { spaceOf, spaceProblem } from "./space"

/**
 * Weekly sites and moving a place between One-time and Weekly. Each action checks its permission
 * here; the database functions check the role and the client again and own every rule.
 */

async function guard(permission: Permission): Promise<string | null> {
  try {
    await requirePermission(permission)
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

const isUuid = (v: unknown): v is string => z.uuid().safeParse(v).success

function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (["P0001", "P0002", "42501", "22023"].includes(error?.code ?? "") && error?.message)
    return error.message
  return fallback
}

const DECISIONS = ["approve", "reject", "restore", "promote", "pause", "resume"] as const
export type WeeklyDecision = (typeof DECISIONS)[number]

export async function reviewWeeklySites(
  ids: string[],
  decision: WeeklyDecision,
  mode: SearchMode,
  reason?: RejectReason | null,
  note?: string | null,
): Promise<ActionResult<{ changed: number }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  const clean = [...new Set(ids)].filter(isUuid)
  if (clean.length === 0) return { ok: false, error: "Pick at least one site." }
  if (!DECISIONS.includes(decision)) return { ok: false, error: "Unknown decision." }
  if (decision === "reject" && (!reason || !REJECT_REASONS.includes(reason)))
    return { ok: false, error: "Pick a reason for rejecting." }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("review_post_sites", {
    p_ids: clean,
    p_decision: decision,
    p_reason: decision === "reject" ? reason! : undefined,
    p_note: note?.trim() ? note.trim().slice(0, 500) : undefined,
    p_search: mode === "manual" ? undefined : mode,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true, data: { changed: Number(data ?? 0) } }
}

const postTypes = z
  .array(z.enum(WEEKLY_POST_TYPES as [string, ...string[]]))
  .min(1, "Pick what you'll post there.")
const rulesNote = z.string().trim().max(1000, "Keep the rules under 1,000 characters.")
const notes = z.string().trim().max(2000, "Keep the notes under 2,000 characters.")
const spaceName = z.string().trim().max(160, "Keep the name under 160 characters.")

const addSchema = z.object({
  url: z.string().trim().min(4, "Paste the site's address.").max(1000, "That address is too long."),
  name: z.string().trim().max(120, "Keep the name under 120 characters."),
  postTypes,
  rulesNote,
  notes,
})
const editSchema = z.object({ id: z.uuid(), spaceName, postTypes, rulesNote, notes })
export type AddWeeklySiteInput = z.input<typeof addSchema>
export type EditWeeklySiteInput = z.input<typeof editSchema>

function formError(error: z.ZodError): { ok: false; error: string; fieldErrors: Record<string, string> } {
  const first = error.issues[0]
  const message = first?.message ?? "Check the form."
  return { ok: false, error: message, fieldErrors: { [String(first?.path[0] ?? "form")]: message } }
}

/** A site or topic place someone found by hand: approved straight away, like a hand-added listing. */
export async function addWeeklySite(
  clientId: string,
  input: AddWeeklySiteInput,
): Promise<ActionResult<{ id: string }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = addSchema.safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const v = parsed.data
  const url = /^https?:\/\//i.test(v.url) ? v.url : `https://${v.url}`
  const bad = (message: string) => ({ ok: false as const, error: message, fieldErrors: { url: message } })
  const key = siteKeyOf(url)
  if (!key) return bad("That doesn't look like a website address.")
  const whole = spaceProblem(url)
  if (whole) return bad(whole)
  const notReady = await setupProblem(clientId)
  if (notReady) return { ok: false, error: notReady }

  const space = spaceOf(url)
  const site = displayHost(key.siteKey)
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("save_post_site", {
    p_client_id: clientId,
    p: {
      site_key: key.siteKey,
      domain: key.domain,
      url,
      // The library keeps the site's own name; the topic place's name belongs to this client's row.
      name: space ? site : v.name || site,
      ...(space ? { space_key: space.key, space_name: v.name || space.name, space_url: space.url } : {}),
      post_types: v.postTypes,
      ...(v.rulesNote ? { rules_note: v.rulesNote } : {}),
      ...(v.notes ? { notes: v.notes } : {}),
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't add the site. Try again.") }
  refresh()
  return { ok: true, data: { id: String(data) } }
}

export async function updateWeeklySite(
  clientId: string,
  input: EditWeeklySiteInput,
): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = editSchema.safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const v = parsed.data
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("save_post_site", {
    p_client_id: clientId,
    p: {
      id: v.id,
      space_name: v.spaceName,
      post_types: v.postTypes,
      rules_note: v.rulesNote,
      notes: v.notes,
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true }
}

/** Move a place to the other tab. `from`: the list its row is in. */
export async function moveLinkKind(
  from: "onetime" | "ai" | "weekly",
  id: string,
): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!["onetime", "ai", "weekly"].includes(from) || !isUuid(id))
    return { ok: false, error: "Unknown place." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("move_link_kind", { p_from: from, p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't move it. Try again.") }
  refresh()
  return { ok: true }
}
