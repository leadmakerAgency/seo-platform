import "server-only"

import { cache } from "react"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import {
  compareVersions,
  pickRelease,
  RELEASE_COLUMNS,
  type ReleaseRow,
} from "@/lib/wp-connector/releases"
import type { SiteSnapshot } from "./inventory"
import type { SyncState } from "./sync-plan"
import type { WpSite } from "./types"

export { SEO_PLUGIN_LABEL, type WpSite } from "./types"

/**
 * True while a WordPress site is connected for this client: with the LeadMaker Connector, or through
 * the WordPress sign-in. WordPress On-Page SEO is shown only then. What onboarding says about the
 * website doesn't count: it stays "WordPress" after a site is disconnected.
 * (RLS: team members who can see the client.)
 */
export const hasWordPressSite = cache(async (clientId: string): Promise<boolean> => {
  const db = await createSupabaseServerClient()
  const [connector, signedIn] = await Promise.all([
    db
      .from("wp_connections")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .neq("status", "removed"),
    db
      .from("social_accounts")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("platform", "wordpress")
      .neq("status", "removed"),
  ])
  return (connector.count ?? 0) + (signedIn.count ?? 0) > 0
})

/** Connector sites of a client for Connections (RLS: team members who can see the client). */

const COLUMNS =
  "id, home_url, status, last_error, last_seen_at, last_checked_at, plugin_version, wp_version, php_version, seo_plugin, seo_plugin_version, page_builder, scopes, transport, wp_user_login, created_at, detected"

type Db = Awaited<ReturnType<typeof createSupabaseServerClient>>

/** Live pages, pages with issues, and pages with a critical issue (hidden from Google). */
async function inventoryCounts(db: Db, connectionId: string) {
  const base = () =>
    db
      .from("wp_pages")
      .select("wp_id", { count: "exact", head: true })
      .eq("connection_id", connectionId)
      .is("deleted_at", null)
  const [pages, withIssues, critical] = await Promise.all([
    base(),
    base().filter("issues", "neq", "{}"),
    base().contains("issues", ["noindex_important"]),
  ])
  return {
    pages: pages.count ?? 0,
    withIssues: withIssues.count ?? 0,
    critical: critical.count ?? 0,
  }
}

export async function getWpSites(clientId: string): Promise<WpSite[]> {
  const db = await createSupabaseServerClient()
  const [{ data }, { data: releases }] = await Promise.all([
    db
      .from("wp_connections")
      .select(COLUMNS)
      .eq("client_id", clientId)
      .neq("status", "removed")
      .order("created_at", { ascending: true }),
    db.from("wp_plugin_releases").select(RELEASE_COLUMNS).is("yanked_at", null).limit(500),
  ])
  const all = (releases ?? []) as ReleaseRow[]
  return Promise.all(
    (data ?? []).map(async (r) => {
      const d = (r.detected ?? {}) as { site?: SiteSnapshot; sync?: SyncState }
      const s = d.site
      const sync = d.sync ?? {}
      return {
        id: r.id,
        homeUrl: r.home_url,
        status: r.status,
        lastError: r.last_error,
        lastSeenAt: r.last_seen_at,
        lastCheckedAt: r.last_checked_at,
        pluginVersion: r.plugin_version,
        updateAvailable: (() => {
          // The newest release this site's WordPress and PHP can run, when it's newer.
          const next = pickRelease(all, { wp: r.wp_version, php: r.php_version?.split("-")[0] })
          return next && r.plugin_version && compareVersions(next.version, r.plugin_version) > 0
            ? next.version
            : null
        })(),
        wpVersion: r.wp_version,
        phpVersion: r.php_version,
        seoPlugin: r.seo_plugin,
        seoPluginVersion: r.seo_plugin_version,
        pageBuilder: r.page_builder,
        scopes: r.scopes ?? [],
        transport: r.transport,
        wpUserLogin: r.wp_user_login,
        createdAt: r.created_at,
        site: s
          ? {
              name: s.name ?? null,
              blogPublic: s.blog_public !== false,
              https: Boolean(s.https),
              theme: s.theme?.name
                ? `${s.theme.name}${s.theme.parent ? ` (child of ${s.theme.parent})` : ""}`
                : null,
              seoName: s.seo_plugin?.name ?? null,
              seoVersion: s.seo_plugin?.version ?? null,
              cachePlugins: s.cache_plugins ?? [],
              securityPlugins: s.security_plugins ?? [],
              readAt: s.read_at ?? null,
            }
          : null,
        sync: {
          lastFullAt: sync.last_full_at ?? null,
          lastIncrementalAt: sync.last_incremental_at ?? null,
          resumePage: sync.page && sync.page > 1 ? sync.page : null,
          lastError: sync.last_error ?? null,
          total: typeof sync.total === "number" ? sync.total : null,
        },
        inventory: await inventoryCounts(db, r.id),
      }
    }),
  )
}

/** For the client Overview: "On-page SEO: 34 pages · 12 with issues". Null without a connector site. */
export async function getWpInventorySummary(
  clientId: string,
): Promise<{ pages: number; withIssues: number; critical: number; discouraged: boolean } | null> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("wp_connections")
    .select("id, detected")
    .eq("client_id", clientId)
    .neq("status", "removed")
  if (!data?.length) return null
  const counts = await Promise.all(data.map((c) => inventoryCounts(db, c.id)))
  return {
    pages: counts.reduce((n, c) => n + c.pages, 0),
    withIssues: counts.reduce((n, c) => n + c.withIssues, 0),
    critical: counts.reduce((n, c) => n + c.critical, 0),
    discouraged: data.some(
      (c) => ((c.detected ?? {}) as { site?: SiteSnapshot }).site?.blog_public === false,
    ),
  }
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
