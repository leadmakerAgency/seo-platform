import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { WpSite } from "./types"

export { SEO_PLUGIN_LABEL, type WpSite } from "./types"

/** Connector sites of a client for Connections (RLS: team members who can see the client). */

const COLUMNS =
  "id, home_url, status, last_error, last_seen_at, last_checked_at, plugin_version, wp_version, php_version, seo_plugin, seo_plugin_version, page_builder, scopes, transport, wp_user_login, created_at"

export async function getWpSites(clientId: string): Promise<WpSite[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("wp_connections")
    .select(COLUMNS)
    .eq("client_id", clientId)
    .neq("status", "removed")
    .order("created_at", { ascending: true })
  return (data ?? []).map((r) => ({
    id: r.id,
    homeUrl: r.home_url,
    status: r.status,
    lastError: r.last_error,
    lastSeenAt: r.last_seen_at,
    lastCheckedAt: r.last_checked_at,
    pluginVersion: r.plugin_version,
    wpVersion: r.wp_version,
    phpVersion: r.php_version,
    seoPlugin: r.seo_plugin,
    seoPluginVersion: r.seo_plugin_version,
    pageBuilder: r.page_builder,
    scopes: r.scopes ?? [],
    transport: r.transport,
    wpUserLogin: r.wp_user_login,
    createdAt: r.created_at,
  }))
}

/** The address the client gave in onboarding, to prefill "Connect a site". */
export async function getWpDefaultSiteUrl(clientId: string): Promise<string | null> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("onboarding_website")
    .select("url")
    .eq("client_id", clientId)
    .maybeSingle()
  return data?.url ?? null
}
