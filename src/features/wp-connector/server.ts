import "server-only"

import { createHash } from "node:crypto"

import type { Db } from "@/lib/dataforseo/client"
import type { Database, Json } from "@/lib/supabase/database.types"
import {
  callSite,
  type CallResult,
  type SiteTarget,
  type Transport,
} from "@/lib/wp-connector/client"
import { isSecret } from "@/lib/wp-connector/sign"
import { allowLocalSites, versionAtLeast } from "@/lib/wp-connector/site"
import { scopesFrom, siteProblem, siteSnapshot } from "./inventory"

/**
 * Server side of the LeadMaker Connector (docs/plans/wp-connector/03-connection-and-auth.md):
 * reading a connection with its Vault secret, the health check (signed `ping`), and asking the
 * plugin to forget its secret. Everything here runs with the service client after the caller's
 * permission was checked.
 */

/** Connections on an older plugin are flagged "update the plugin". */
export const MIN_PLUGIN_VERSION = "1.0.0"

export type WpConnectionRow = Database["public"]["Tables"]["wp_connections"]["Row"]

export const toTarget = (r: WpConnectionRow): SiteTarget => ({
  id: r.id,
  homeUrl: r.home_url,
  siteUrl: r.site_url,
  restUrl: r.rest_url,
  ajaxUrl: r.ajax_url,
  transport: r.transport,
})

/** A connection and its decrypted secret (null when removed or missing). */
export async function loadConnection(
  admin: Db,
  id: string,
): Promise<{ row: WpConnectionRow; secret: string | null } | null> {
  const { data: row } = await admin.from("wp_connections").select("*").eq("id", id).maybeSingle()
  if (!row || row.status === "removed") return null
  const { data: secret } = await admin.rpc("wp_connection_secret", { p_id: id })
  return { row, secret: isSecret(secret) ? secret : null }
}

/** Calls an op on a connection; the caller has checked permissions. */
export async function callConnection<T = unknown>(
  admin: Db,
  id: string,
  op: string,
  args: Record<string, unknown> = {},
  opts: { read?: boolean; timeoutMs?: number; freshTransport?: boolean } = {},
): Promise<CallResult<T> & { row?: WpConnectionRow }> {
  const c = await loadConnection(admin, id)
  if (!c) return { ok: false, code: "not_connected", message: "Unknown site.", transport: null }
  if (!c.secret) {
    return {
      ok: false,
      code: "not_connected",
      message: "The site's signing secret is missing. Reconnect it.",
      transport: null,
      row: c.row,
    }
  }
  // freshTransport: try the ways in from the top (REST first) instead of the remembered one.
  const target = { ...toTarget(c.row), ...(opts.freshTransport ? { transport: null } : {}) }
  const r = await callSite<T>(target, c.secret, op, args, {
    read: opts.read,
    timeoutMs: opts.timeoutMs,
    allowLocal: allowLocalSites(),
  })
  return { ...r, row: c.row }
}

type PingData = {
  wp_version?: string
  php_version?: string
  seo_plugin?: { slug?: string; version?: string | null }
  page_builder?: string | null
  scopes?: string[]
}

/** Facts from a ping or an event, in the shape wp_set_status takes. */
export function factsFrom(
  data: unknown,
  extra: { transport?: Transport | null; pluginVersion?: string | null } = {},
): Json {
  const d = (data && typeof data === "object" ? data : {}) as PingData
  const facts: Record<string, Json> = {}
  if (extra.transport) facts.transport = extra.transport
  if (extra.pluginVersion) facts.plugin_version = extra.pluginVersion
  if (typeof d.wp_version === "string") facts.wp_version = d.wp_version.slice(0, 40)
  if (typeof d.php_version === "string") facts.php_version = d.php_version.slice(0, 40)
  if (d.seo_plugin && typeof d.seo_plugin.slug === "string") {
    facts.seo_plugin = {
      slug: d.seo_plugin.slug,
      version: typeof d.seo_plugin.version === "string" ? d.seo_plugin.version : null,
    }
  }
  if ("page_builder" in d)
    facts.page_builder = typeof d.page_builder === "string" ? d.page_builder : null
  if (Array.isArray(d.scopes))
    facts.scopes = d.scopes.filter((s): s is string => typeof s === "string").slice(0, 20)
  return facts
}

/**
 * The health check: a signed ping through the transports, then site.info (when the client lets
 * us read). Records versions, the transport that worked and the site snapshot. Needs attention
 * when the plugin is out of date, reading is switched off, or search engines are blocked.
 */
export async function checkWpConnection(
  admin: Db,
  id: string,
): Promise<{ connected: boolean; message: string | null }> {
  // From the top each time, so a site that fell back once (a slow first request) returns to REST.
  const r = await callConnection<PingData>(
    admin,
    id,
    "ping",
    {},
    { read: true, timeoutMs: 20_000, freshTransport: true },
  )
  if (!r.row) return { connected: false, message: r.ok ? null : r.message }

  if (r.ok) {
    const facts = factsFrom(r.data, { transport: r.transport, pluginVersion: r.pluginVersion })
    const attention = async (message: string) => {
      await admin.rpc("wp_set_status", {
        p_id: id,
        p_status: "needs_attention",
        p_error: message,
        p: facts,
      })
      return { connected: false, message }
    }
    if (!versionAtLeast(r.pluginVersion, MIN_PLUGIN_VERSION)) {
      return attention(
        `The plugin is out of date (${r.pluginVersion ?? "unknown"}). Update the LeadMaker Connector in WordPress (Dashboard → Updates).`,
      )
    }
    const scopes = scopesFrom(r.data?.scopes)
    if (scopes.includes("content.read")) {
      const info = await callConnection(
        admin,
        id,
        "site.info",
        {},
        { read: true, timeoutMs: 20_000 },
      )
      const site = info.ok ? siteSnapshot(info.data) : null
      if (site) {
        await admin.rpc("wp_merge_detected", { p_id: id, p: { site } as unknown as Json })
        const problem = siteProblem(site)
        if (problem) return attention(problem)
      }
    } else {
      const problem = siteProblem({ blog_public: true, scopes })
      if (problem) return attention(problem)
    }
    await admin.rpc("wp_set_status", { p_id: id, p_status: "connected", p_error: "", p: facts })
    return { connected: true, message: null }
  }
  await admin.rpc("wp_set_status", {
    p_id: id,
    p_status: "needs_attention",
    p_error: r.message,
    p: {},
  })
  return { connected: false, message: r.message }
}

/** Asks the plugin to forget its secret before we remove the connection. Best effort. */
export async function tellSiteToDisconnect(admin: Db, id: string): Promise<boolean> {
  const r = await callConnection(admin, id, "connection.disconnect", {}, { timeoutMs: 10_000 })
  return r.ok
}

/** Rate limits for the public machine routes. The key is a hash: no IP address is stored. */
export function clientIp(headers: Headers) {
  return (headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "unknown")
    .trim()
    .slice(0, 100)
}

export async function withinRateLimit(
  admin: Db,
  route: string,
  headers: Headers,
  limit: number,
  windowSeconds: number,
) {
  const key = createHash("sha256")
    .update(`wp:${route}:${clientIp(headers)}`)
    .digest("hex")
  const { data, error } = await admin.rpc("hit_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  })
  return error ? true : data !== false
}
