import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"

/** Connector sites of a client for Connections (RLS: team members who can see the client). */

export type WpSite = {
  id: string
  homeUrl: string
  status: "connected" | "needs_attention" | "removed"
  lastError: string | null
  lastSeenAt: string | null
  lastCheckedAt: string | null
  pluginVersion: string | null
  wpVersion: string | null
  phpVersion: string | null
  seoPlugin: "yoast" | "rankmath" | "aioseo" | "seopress" | "tsf" | "none" | "other"
  seoPluginVersion: string | null
  pageBuilder: string | null
  scopes: string[]
  transport: "rest" | "rest_route" | "ajax" | null
  wpUserLogin: string | null
  createdAt: string
}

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

export const SEO_PLUGIN_LABEL: Record<WpSite["seoPlugin"], string> = {
  yoast: "Yoast SEO",
  rankmath: "Rank Math",
  aioseo: "All in One SEO",
  seopress: "SEOPress",
  tsf: "The SEO Framework",
  none: "No SEO plugin",
  other: "Another SEO plugin",
}
