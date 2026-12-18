"use server"

import { refresh } from "next/cache"
import { after } from "next/server"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import type { Db } from "@/lib/dataforseo/client"
import { KEYWORD_ROLES, SITE_PAGE_TYPES, type KeywordRole, type SitePageType } from "@/lib/keyword-role/types"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"

import { classifyClient, typeClientPages } from "./job"

/**
 * Keyword role actions (docs/plans/keyword-roles/00-plan.md, section 6). Each checks
 * `rankings.manage`; the database functions check the role and the client again.
 */

async function guard(): Promise<string | null> {
  try {
    await requirePermission("rankings.manage")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)

function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if ((error?.code === "P0001" || error?.code === "42501") && error.message) return error.message
  return fallback
}

/** Works the client's due roles out right after the response (free: no DataForSEO). */
function classifySoon(clientId: string, pagesToo = false) {
  if (!hasSupabaseSecretKey()) return
  after(async () => {
    try {
      const db = createSupabaseAdminClient() as Db
      if (pagesToo) await typeClientPages(db, clientId)
      await classifyClient(db, clientId)
    } catch (e) {
      console.error("[keyword-roles] could not classify", clientId, e)
    }
  })
}

export async function setKeywordRole(keywordId: string, role: KeywordRole, page: string | null, note: string | null): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(keywordId) || !(KEYWORD_ROLES as readonly string[]).includes(role)) return { ok: false, error: "Pick where this keyword belongs." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("set_keyword_role", {
    p_keyword_id: keywordId,
    p_role: role,
    p_page: page?.trim().slice(0, 200) || undefined,
    p_note: note?.trim().slice(0, 500) || undefined,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save it. Try again.") }
  refresh()
  return { ok: true }
}

export async function clearKeywordRole(keywordId: string): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(keywordId)) return { ok: false, error: "Unknown keyword." }
  const supabase = await createSupabaseServerClient()
  const { data: k } = await supabase.from("keywords").select("client_id").eq("id", keywordId).maybeSingle()
  const { error } = await supabase.rpc("clear_keyword_role", { p_keyword_id: keywordId })
  if (error) return { ok: false, error: dbError(error, "Couldn't reset it. Try again.") }
  if (k) classifySoon(k.client_id)
  refresh()
  return { ok: true }
}

export type ServiceInput = { kind: "service" | "city"; name: string; synonyms: string[]; is_main: boolean; page_id: string | null }

export async function saveClientServices(clientId: string, rows: ServiceInput[]): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId) || !Array.isArray(rows)) return { ok: false, error: "Unknown client." }
  const clean = rows
    .filter((r) => (r.kind === "service" || r.kind === "city") && typeof r.name === "string" && r.name.trim())
    .slice(0, 200)
    .map((r) => ({
      kind: r.kind,
      name: r.name.trim().slice(0, 120),
      synonyms: (Array.isArray(r.synonyms) ? r.synonyms : [])
        .map((s) => String(s).trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 20),
      is_main: Boolean(r.is_main),
      page_id: isUuid(r.page_id) ? r.page_id : null,
    }))
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("save_client_services", { p_client_id: clientId, p_rows: clean as unknown as Json })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the services and cities. Try again.") }
  classifySoon(clientId, true)
  refresh()
  return { ok: true }
}

export async function setSitePageType(pageId: string, type: SitePageType | null): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(pageId) || (type !== null && !(SITE_PAGE_TYPES as readonly string[]).includes(type))) {
    return { ok: false, error: "Pick a page type." }
  }
  const supabase = await createSupabaseServerClient()
  const { data: page } = await supabase.from("site_pages").select("client_id").eq("id", pageId).maybeSingle()
  const { error } = await supabase.rpc("set_site_page_type", { p_page_id: pageId, p_type: type })
  if (error) return { ok: false, error: dbError(error, "Couldn't change the page type. Try again.") }
  if (page) classifySoon(page.client_id, type === null)
  refresh()
  return { ok: true }
}

/** "Check again": works every keyword of the client out now (no new Google results). */
export async function recheckRoles(clientId: string): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: "The app's service key isn't set up." }
  const supabase = await createSupabaseServerClient()
  // The team must see the client (RLS) before the service role works on it.
  const { data: seen } = await supabase.from("clients").select("id").eq("id", clientId).maybeSingle()
  if (!seen) return { ok: false, error: "Unknown client." }
  const db = createSupabaseAdminClient() as Db
  const { data: ids } = await db.from("keywords").select("id").eq("client_id", clientId).is("archived_at", null)
  try {
    await typeClientPages(db, clientId)
    await classifyClient(db, clientId, (ids ?? []).map((r) => r.id))
  } catch (e) {
    console.error("[keyword-roles] recheck failed", e)
    return { ok: false, error: "Couldn't work the roles out. Try again in a minute." }
  }
  refresh()
  return { ok: true }
}
