"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { isBusinessType } from "./schema-build"
import { buildClientSchema, sendSiteChange, type WpRedirect } from "./site-tools"

/**
 * Redirects and LocalBusiness schema on a LeadMaker Connector site
 * (docs/plans/wp-connector/08-redirects-schema.md). Each action checks `website.edit`;
 * start_wp_site_change checks the role and client again and records the change.
 */

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)
const NO_SERVICE = "The server is missing SUPABASE_SECRET_KEY, so it can't change the site."

async function guard(): Promise<string | null> {
  try {
    await requirePermission("website.edit")
    return null
  } catch (e) {
    if (e instanceof PermissionError) return e.message
    throw e
  }
}

function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (error?.message && ["P0001", "42501", "22023"].includes(error.code ?? "")) return error.message
  return fallback
}

/** The site, when the person can see it (RLS) and it isn't removed. */
async function visibleSite(connectionId: string) {
  if (!isUuid(connectionId)) return null
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("wp_connections")
    .select("id, client_id, home_url, status, scopes, clients(name)")
    .eq("id", connectionId)
    .maybeSingle()
  return data && data.status !== "removed" ? data : null
}

async function start(
  connectionId: string,
  kind: "redirect" | "schema",
  fields: Record<string, unknown>,
  reverts: string | null = null,
): Promise<{ id: string } | { error: string }> {
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("start_wp_site_change", {
    p_connection_id: connectionId,
    p_kind: kind,
    p_fields: fields as never,
    ...(reverts ? { p_reverts: reverts } : {}),
  })
  if (error || !data) return { error: dbError(error, "Couldn't start the change.") }
  return { id: data }
}

const SCOPE_OFF: Record<string, string> = {
  redirect: "The client switched off “Manage redirects” in the LeadMaker Connector settings.",
  schema:
    "The client switched off “Add business details for search engines” in the LeadMaker Connector settings.",
}

const admin = () => createSupabaseAdminClient() as unknown as Db

export type RedirectResult = ActionResult<{ redirect: WpRedirect | null }>

type RedirectAnswer = { redirect?: Record<string, unknown> }

/** Add a redirect. A live page at the old address needs `force` (the site says so first). */
export async function addWpRedirect(
  connectionId: string,
  input: { source: string; target: string; code: number; force?: boolean },
  reverts: string | null = null,
): Promise<RedirectResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const site = await visibleSite(connectionId)
  if (!site) return { ok: false, error: "Unknown site." }
  const code = [301, 302, 410].includes(input.code) ? input.code : 301
  const source = typeof input.source === "string" ? input.source.trim().slice(0, 300) : ""
  const target = code === 410 ? "" : typeof input.target === "string" ? input.target.trim().slice(0, 2000) : ""
  if (!source) return { ok: false, error: "Enter the old address, like /old-page." }
  if (code !== 410 && !target)
    return { ok: false, error: "Enter where it should go: a path on the site or an https address." }

  const started = await start(
    connectionId,
    "redirect",
    { action: "create", source, target, code, ...(input.force ? { force: true } : {}) },
    reverts,
  )
  if ("error" in started) return { ok: false, error: started.error }
  const r = await sendSiteChange<RedirectAnswer>(
    admin(),
    { id: started.id, connectionId },
    "redirects.create",
    { source, target, code, force: input.force === true },
    (d) => ({ before: null, after: d.redirect ?? null }),
  )
  refresh()
  if (!r.ok) {
    if (r.code === "scope_disabled") return { ok: false, error: SCOPE_OFF.redirect }
    if (r.code === "live_page") {
      const title = typeof r.details?.title === "string" ? r.details.title : ""
      return {
        ok: false,
        error: `${title ? `“${title}”` : "A live page"} is at this address. Redirecting it hides that page from visitors.`,
        fieldErrors: { live_page: title || "live" },
      }
    }
    return { ok: false, error: r.message }
  }
  return { ok: true, data: { redirect: (r.data.redirect as WpRedirect | undefined) ?? null } }
}

/** Delete one of LeadMaker's redirects. */
export async function deleteWpRedirect(
  connectionId: string,
  id: number,
  reverts: string | null = null,
): Promise<RedirectResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: "Unknown redirect." }
  if (!(await visibleSite(connectionId))) return { ok: false, error: "Unknown site." }

  const started = await start(connectionId, "redirect", { action: "delete", id }, reverts)
  if ("error" in started) return { ok: false, error: started.error }
  const r = await sendSiteChange<RedirectAnswer>(
    admin(),
    { id: started.id, connectionId },
    "redirects.delete",
    { id },
    (d) => ({ before: d.redirect ?? null, after: null }),
  )
  refresh()
  if (!r.ok) {
    if (r.code === "scope_disabled") return { ok: false, error: SCOPE_OFF.redirect }
    return { ok: false, error: r.message }
  }
  return { ok: true, data: { redirect: null } }
}

/** Undo a redirect change: delete what was added, or add again what was deleted. */
export async function undoWpRedirectChange(changeId: string): Promise<RedirectResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(changeId)) return { ok: false, error: "Unknown change." }
  const db = await createSupabaseServerClient()
  const { data: ch } = await db
    .from("wp_changes")
    .select("id, connection_id, kind, status, fields, before, after, reverted_by_change_id")
    .eq("id", changeId)
    .maybeSingle()
  if (!ch || ch.kind !== "redirect" || ch.status !== "applied")
    return { ok: false, error: "Only applied redirect changes can be undone." }
  if (ch.reverted_by_change_id) return { ok: false, error: "This change was already undone." }
  const fields = (ch.fields ?? {}) as Record<string, unknown>
  if (fields.action === "create") {
    const after = (ch.after ?? {}) as Record<string, unknown>
    if (!Number.isInteger(after.id)) return { ok: false, error: "This change can't be undone." }
    return deleteWpRedirect(ch.connection_id, after.id as number, ch.id)
  }
  const before = (ch.before ?? {}) as Record<string, unknown>
  if (typeof before.source !== "string") return { ok: false, error: "This change can't be undone." }
  return addWpRedirect(
    ch.connection_id,
    {
      source: before.source,
      target: typeof before.target === "string" ? before.target : "",
      code: Number.isInteger(before.code) ? (before.code as number) : 301,
      force: true,
    },
    ch.id,
  )
}

// ---------------------------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------------------------

/** Build the LocalBusiness JSON-LD from the business profile (on the server) and send it. */
export async function sendWpSchema(
  connectionId: string,
  input: { type: string; where: "front" | "all" },
): Promise<ActionResult<{ where: string }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const site = await visibleSite(connectionId)
  if (!site) return { ok: false, error: "Unknown site." }
  if (!isBusinessType(input.type)) return { ok: false, error: "Choose a business type." }
  const where = input.where === "all" ? "all" : "front"
  const clientName = (site.clients as { name: string } | null)?.name ?? ""

  const db = (await createSupabaseServerClient()) as unknown as Db
  const { built } = await buildClientSchema(
    db,
    { id: site.client_id, name: clientName },
    site.home_url,
    input.type,
  )
  if (!built.schema) {
    const missing = built.gaps.filter((g) => g.required).map((g) => g.label.toLowerCase())
    return { ok: false, error: `The business profile is missing: ${missing.join(", ")}.` }
  }

  const started = await start(connectionId, "schema", { action: "set", type: input.type, where })
  if ("error" in started) return { ok: false, error: started.error }
  const r = await sendSiteChange<{ previous?: Record<string, unknown> | null }>(
    admin(),
    { id: started.id, connectionId },
    "schema.set",
    { json: built.schema, where },
    (d) => ({
      before: d.previous ? { schema: d.previous } : null,
      after: { schema: built.schema, where },
    }),
  )
  refresh()
  if (!r.ok) {
    if (r.code === "scope_disabled") return { ok: false, error: SCOPE_OFF.schema }
    if (r.code === "unknown_op")
      return {
        ok: false,
        error: "The site has an older LeadMaker Connector without schema. Update the plugin on the site.",
      }
    return { ok: false, error: r.message }
  }
  return { ok: true, data: { where } }
}

/** Remove LeadMaker's schema from the site. */
export async function removeWpSchema(connectionId: string): Promise<ActionResult<{ cleared: boolean }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  if (!(await visibleSite(connectionId))) return { ok: false, error: "Unknown site." }
  const started = await start(connectionId, "schema", { action: "clear" })
  if ("error" in started) return { ok: false, error: started.error }
  const r = await sendSiteChange<{ cleared?: boolean; previous?: Record<string, unknown> | null }>(
    admin(),
    { id: started.id, connectionId },
    "schema.clear",
    {},
    (d) => ({ before: d.previous ? { schema: d.previous } : null, after: null }),
  )
  refresh()
  if (!r.ok) {
    if (r.code === "scope_disabled") return { ok: false, error: SCOPE_OFF.schema }
    return { ok: false, error: r.message }
  }
  return { ok: true, data: { cleared: r.data.cleared === true } }
}
