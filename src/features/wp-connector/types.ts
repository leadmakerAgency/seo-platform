/** Shared by the server queries and the Connections card (no server imports here). */

export type WpSite = {
  id: string
  homeUrl: string
  status: "connected" | "needs_attention" | "removed"
  lastError: string | null
  lastSeenAt: string | null
  lastCheckedAt: string | null
  pluginVersion: string | null
  /** A newer plugin release this site can install (WordPress → Dashboard → Updates), or null. */
  updateAvailable: string | null
  wpVersion: string | null
  phpVersion: string | null
  seoPlugin: "yoast" | "rankmath" | "aioseo" | "seopress" | "tsf" | "none" | "other"
  seoPluginVersion: string | null
  pageBuilder: string | null
  scopes: string[]
  transport: "rest" | "rest_route" | "ajax" | null
  wpUserLogin: string | null
  createdAt: string
  /** From site.info (null until the first health check reads it). */
  site: {
    name: string | null
    blogPublic: boolean
    https: boolean
    theme: string | null
    seoName: string | null
    seoVersion: string | null
    cachePlugins: string[]
    securityPlugins: string[]
    readAt: string | null
  } | null
  sync: {
    lastFullAt: string | null
    lastIncrementalAt: string | null
    /** A sync stopped half-way and will continue (next page). */
    resumePage: number | null
    lastError: string | null
    total: number | null
  }
  inventory: { pages: number; withIssues: number; critical: number }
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
