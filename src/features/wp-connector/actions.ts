"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/features/tasks/schemas"
import { getCurrentMember, PermissionError, requirePermission } from "@/lib/auth"
import type { Db } from "@/lib/dataforseo/client"
import { can } from "@/lib/roles"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { allowLocalSites, normalizeSiteUrl, oneClickUrl } from "@/lib/wp-connector/site"
import type { SiteSnapshot } from "./inventory"
import { cleanSeoFields, type SeoFields } from "./seo-fields"
import { sendSeoChange, type SeoChangeDone, type SeoChangeOutcome } from "./seo-edit"
import { checkWpConnection, tellSiteToDisconnect } from "./server"
import { syncConnection } from "./sync"

/**
 * Connections → LeadMaker Connector (docs/plans/wp-connector/03-connection-and-auth.md).
 * Every action checks `connections.manage`; the database functions check the role and client again.
 * Secrets never leave the server.
 */

async function guard(
  permission: "connections.manage" | "website.edit" = "connections.manage",
): Promise<string | null> {
  try {
    await requirePermission(permission)
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

/** Either permission is enough (Sync now is on Connections and on the On-page SEO page). */
async function guardAny(...permissions: ("connections.manage" | "website.edit")[]) {
  const member = await getCurrentMember()
  return permissions.some((p) => can(member.role, p))
    ? null
    : "You don't have permission to do this."
}

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)
const NO_SECRET = "The server isn't set up for this yet: SUPABASE_SECRET_KEY is missing."

function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (error?.message && ["P0001", "42501", "22023"].includes(error.code ?? "")) return error.message
  return fallback
}

export type ConnectCode = { code: string; expiresAt: string; siteUrl: string; oneClickUrl: string }

/** A one-time code (30 minutes) for the site at `siteUrl`, plus the one-click approve link. */
export async function createWpConnectCode(
  clientId: string,
  siteUrl: string,
): Promise<ActionResult<ConnectCode>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const site = normalizeSiteUrl(siteUrl, allowLocalSites())
  if (!site)
    return { ok: false, error: "Enter the website's public address, like https://example.com." }

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("create_wp_connect_code", {
    p_client_id: clientId,
    p_site_url: site,
  })
  const r = (data ?? {}) as { code?: string; expires_at?: string; site_url?: string }
  if (error || !r.code || !r.expires_at)
    return { ok: false, error: dbError(error, "Couldn't make a code.") }
  return {
    ok: true,
    data: {
      code: r.code,
      expiresAt: r.expires_at,
      siteUrl: site,
      oneClickUrl: oneClickUrl(site, r.code),
    },
  }
}

/** Visible to the person (RLS) and not removed. */
async function visibleSite(id: string) {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("wp_connections")
    .select("id, client_id, status")
    .eq("id", id)
    .maybeSingle()
  return data && data.status !== "removed" ? data : null
}

/** "Check": a signed ping through the transports. */
export async function checkWpSite(
  id: string,
): Promise<ActionResult<{ connected: boolean; message: string | null }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id) || !(await visibleSite(id))) return { ok: false, error: "Unknown site." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SECRET }
  const result = await checkWpConnection(createSupabaseAdminClient() as unknown as Db, id)
  refresh()
  return { ok: true, data: result }
}

/** "Disconnect": asks the plugin to forget its secret (best effort), then removes the connection. */
export async function removeWpSite(id: string): Promise<ActionResult<{ siteForgot: boolean }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id) || !(await visibleSite(id))) return { ok: false, error: "Unknown site." }
  let siteForgot = false
  if (hasSupabaseSecretKey()) {
    try {
      siteForgot = await tellSiteToDisconnect(createSupabaseAdminClient() as unknown as Db, id)
    } catch {
      siteForgot = false
    }
  }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("remove_wp_connection", { p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't disconnect the site.") }
  refresh()
  return { ok: true, data: { siteForgot } }
}

/**
 * "Sync now": a full sync the first time (or when one is half-way), otherwise the changes since
 * the last sync. A large site continues in the background (every 5 minutes) until done.
 */
export async function syncWpSite(id: string): Promise<
  ActionResult<{
    stored: number
    done: boolean
    mode: "full" | "incremental" | null
    message: string | null
  }>
> {
  const denied = await guardAny("connections.manage", "website.edit")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id) || !(await visibleSite(id))) return { ok: false, error: "Unknown site." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SECRET }
  const r = await syncConnection(createSupabaseAdminClient() as unknown as Db, id, {
    want: "incremental",
    minGapMs: 0,
    maxMs: 40_000,
  })
  refresh()
  if (r.error) return { ok: false, error: r.error }
  if (!r.ran)
    return {
      ok: true,
      data: {
        stored: 0,
        done: false,
        mode: null,
        message: "A sync is already running. Try again in a minute.",
      },
    }
  return { ok: true, data: { stored: r.stored, done: r.done, mode: r.mode, message: null } }
}

// ActionResult distributes over a union, so the outcome is passed through as one value.
const seoResult = (outcome: SeoChangeOutcome): ActionResult<SeoChangeDone> =>
  outcome.status === "failed"
    ? { ok: false, error: outcome.message }
    : ({ ok: true, data: outcome } as ActionResult<SeoChangeDone>)

/**
 * Changes the SEO fields of one page (docs/plans/wp-connector/05-seo-adapters.md). Unless
 * `overwrite`, the site must still hold the values of the last sync: otherwise nothing changes
 * and the answer is a conflict with the site's current values.
 */
export async function updateWpPageSeo(
  connectionId: string,
  wpId: number,
  fields: SeoFields,
  opts: { overwrite?: boolean } = {},
): Promise<ActionResult<SeoChangeDone>> {
  const denied = await guard("website.edit")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(connectionId) || !Number.isInteger(wpId) || wpId <= 0)
    return { ok: false, error: "Unknown page." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SECRET }

  const supabase = await createSupabaseServerClient()
  const { data: site } = await supabase
    .from("wp_connections")
    .select("id, home_url, status, scopes, detected")
    .eq("id", connectionId)
    .maybeSingle()
  if (!site || site.status === "removed") return { ok: false, error: "Unknown site." }
  // An empty list means the site never reported its scopes: the plugin decides.
  if (site.scopes.length > 0 && !site.scopes.includes("seo.write"))
    return {
      ok: false,
      error: "The client switched off “Edit SEO” in the LeadMaker Connector settings.",
    }
  const snapshot = ((site.detected ?? {}) as { site?: SiteSnapshot }).site
  const clean = cleanSeoFields(fields, {
    homeUrl: site.home_url,
    supports: snapshot?.seo_plugin.supports ?? null,
  })
  if (!clean.ok) return { ok: false, error: clean.error }

  const { data, error } = await supabase.rpc("start_wp_seo_change", {
    p_connection_id: connectionId,
    p_wp_id: wpId,
    p_fields: clean.fields as Json,
    p_overwrite: opts.overwrite ?? false,
  })
  const started = (data ?? {}) as { id?: string; expect?: Record<string, unknown> | null }
  if (error || !started.id)
    return { ok: false, error: dbError(error, "Couldn't start the change.") }

  const outcome = await sendSeoChange(createSupabaseAdminClient() as unknown as Db, {
    id: started.id,
    connectionId,
    wpId,
    fields: clean.fields,
    expect: started.expect ?? null,
  })
  refresh()
  return seoResult(outcome)
}

/** Undo: sends a change's "before" values back, if the page still shows its "after" values. */
export async function undoWpChange(changeId: string): Promise<ActionResult<SeoChangeDone>> {
  const denied = await guard("website.edit")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(changeId)) return { ok: false, error: "Unknown change." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SECRET }

  const supabase = await createSupabaseServerClient()
  const { data: original } = await supabase
    .from("wp_changes")
    .select("id, connection_id, wp_id")
    .eq("id", changeId)
    .maybeSingle()
  if (!original) return { ok: false, error: "Unknown change." }

  const { data, error } = await supabase.rpc("start_wp_seo_revert", { p_change_id: changeId })
  const started = (data ?? {}) as {
    id?: string
    fields?: SeoFields
    expect?: Record<string, unknown> | null
  }
  if (error || !started.id || !started.fields)
    return { ok: false, error: dbError(error, "Couldn't undo the change.") }

  const outcome = await sendSeoChange(createSupabaseAdminClient() as unknown as Db, {
    id: started.id,
    connectionId: original.connection_id,
    wpId: original.wp_id,
    fields: started.fields,
    expect: started.expect ?? null,
  })
  refresh()
  return seoResult(outcome)
}
