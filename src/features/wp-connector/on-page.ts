import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import { siteHost } from "@/lib/wp-connector/site"
import type { SiteSnapshot } from "./inventory"
import type { IssueCode } from "./issues"
import type { SyncState } from "./sync-plan"
import type { WpSite } from "./types"

/**
 * The On-page SEO page's data (docs/plans/wp-connector/06-on-page-seo-ui.md). Everything goes
 * through the signed-in person's session, so RLS decides what they see.
 */

export const PAGE_SIZE = 100

export type OnPageSite = {
  id: string
  homeUrl: string
  host: string
  name: string | null
  status: WpSite["status"]
  lastError: string | null
  seoPlugin: WpSite["seoPlugin"]
  seoName: string | null
  /** The fields this site's SEO plugin lets us change (null: not reported yet). */
  supports: string[] | null
  supportsFocus: boolean
  blogPublic: boolean
  canWrite: boolean
  scopes: string[]
  lastSyncAt: string | null
  syncing: boolean
}

export type OnPageFilter = {
  issue: IssueCode | "any" | null
  type: "page" | "post" | null
  q: string | null
  sort: "issues" | "modified" | "title"
  page: number
}

export type OnPageRow = {
  wpId: number
  type: string
  status: string
  title: string
  url: string | null
  seoTitle: string | null
  seoDescription: string | null
  seoTemplate: boolean
  focusKeyword: string | null
  canonical: string | null
  noindex: boolean
  builder: string | null
  wordCount: number | null
  issues: IssueCode[]
  modifiedAt: string | null
  isFrontPage: boolean
}

export type OnPageChange = {
  id: string
  wpId: number
  pageTitle: string | null
  pageUrl: string | null
  fields: string[]
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  status: "pending" | "applied" | "failed" | "conflict"
  error: string | null
  actor: string | null
  createdAt: string
  isUndo: boolean
  undone: boolean
}

const ROW_COLUMNS =
  "wp_id, type, status, title, url, seo_title, seo_description, seo_template, focus_keyword, canonical, noindex, builder, word_count, issues, modified_at, is_front_page"

/** The client's connector sites, newest working one first. */
export async function getOnPageSites(clientId: string): Promise<OnPageSite[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("wp_connections")
    .select("id, home_url, status, last_error, seo_plugin, scopes, detected, created_at")
    .eq("client_id", clientId)
    .neq("status", "removed")
    .order("created_at", { ascending: true })
  return (data ?? []).map((r) => {
    const d = (r.detected ?? {}) as { site?: SiteSnapshot; sync?: SyncState }
    const sync = d.sync ?? {}
    const lastSync = [sync.last_incremental_at, sync.last_full_at].filter(Boolean).sort().at(-1)
    return {
      id: r.id,
      homeUrl: r.home_url,
      host: siteHost(r.home_url) ?? r.home_url,
      name: d.site?.name ?? null,
      status: r.status,
      lastError: r.last_error,
      seoPlugin: r.seo_plugin,
      seoName: d.site?.seo_plugin?.name || null,
      supports: d.site?.seo_plugin?.supports ?? null,
      supportsFocus: d.site?.seo_plugin?.supports_focus ?? false,
      blogPublic: d.site?.blog_public !== false,
      canWrite: r.scopes.length === 0 || r.scopes.includes("seo.write"),
      /** The plugin's switches; empty means everything is on (older plugin answers). */
      scopes: r.scopes as string[],
      lastSyncAt: lastSync ?? null,
      syncing: Boolean(sync.page && sync.page > 1),
    }
  })
}

/** Counts per issue, plus "_all" and "_any". */
export async function getIssueCounts(connectionId: string): Promise<Record<string, number>> {
  const db = await createSupabaseServerClient()
  const { data } = await db.rpc("wp_issue_counts", { p_connection_id: connectionId })
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries((data ?? {}) as Record<string, unknown>))
    if (typeof v === "number") out[k] = v
  return out
}

const toRow = (r: Record<string, unknown>): OnPageRow => ({
  wpId: Number(r.wp_id),
  type: String(r.type),
  status: String(r.status),
  title: String(r.title ?? ""),
  url: (r.url as string | null) ?? null,
  seoTitle: (r.seo_title as string | null) ?? null,
  seoDescription: (r.seo_description as string | null) ?? null,
  seoTemplate: Boolean(r.seo_template),
  focusKeyword: (r.focus_keyword as string | null) ?? null,
  canonical: (r.canonical as string | null) ?? null,
  noindex: Boolean(r.noindex),
  builder: (r.builder as string | null) ?? null,
  wordCount: (r.word_count as number | null) ?? null,
  issues: ((r.issues as string[] | null) ?? []) as IssueCode[],
  modifiedAt: (r.modified_at as string | null) ?? null,
  isFrontPage: Boolean(r.is_front_page),
})

/** "a%b_c" → "a\%b\_c", and commas dropped (they separate PostgREST filters). */
const likeSafe = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()]/g, " ")

function query(
  db: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  connectionId: string,
  f: Omit<OnPageFilter, "page" | "sort">,
) {
  let q = db
    .from("wp_pages")
    .select(ROW_COLUMNS, { count: "exact" })
    .eq("connection_id", connectionId)
    .is("deleted_at", null)
  if (f.issue === "any") q = q.filter("issues", "neq", "{}")
  else if (f.issue) q = q.contains("issues", [f.issue])
  if (f.type) q = q.eq("type", f.type)
  if (f.q) {
    const term = `%${likeSafe(f.q)}%`
    q = q.or(`title.ilike.${term},url.ilike.${term},seo_title.ilike.${term}`)
  }
  return q
}

/** One page of rows (PAGE_SIZE) and the total matching the filter. */
export async function getOnPageRows(
  connectionId: string,
  f: OnPageFilter,
): Promise<{ rows: OnPageRow[]; total: number }> {
  const db = await createSupabaseServerClient()
  let q = query(db, connectionId, f)
  if (f.sort === "title") q = q.order("title", { ascending: true })
  else if (f.sort === "modified")
    q = q.order("modified_at", { ascending: false, nullsFirst: false })
  else
    q = q
      .order("issue_score", { ascending: false })
      .order("is_front_page", { ascending: false })
      .order("modified_at", { ascending: false, nullsFirst: false })
  const from = (Math.max(1, f.page) - 1) * PAGE_SIZE
  const { data, count } = await q.order("wp_id").range(from, from + PAGE_SIZE - 1)
  return { rows: (data ?? []).map((r) => toRow(r as Record<string, unknown>)), total: count ?? 0 }
}

/** Every row matching the filter, for the CSV (at most 20,000). */
export async function getOnPageRowsForCsv(
  connectionId: string,
  f: Omit<OnPageFilter, "page" | "sort">,
): Promise<OnPageRow[]> {
  const db = await createSupabaseServerClient()
  const out: OnPageRow[] = []
  for (let from = 0; from < 20_000; from += 1000) {
    const { data } = await query(db, connectionId, f)
      .order("wp_id")
      .range(from, from + 999)
    out.push(...(data ?? []).map((r) => toRow(r as Record<string, unknown>)))
    if (!data || data.length < 1000) break
  }
  return out
}

const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null

/** The latest changes of a site (or of one page), newest first. */
export async function getOnPageChanges(
  connectionId: string,
  opts: { wpId?: number; limit?: number } = {},
): Promise<OnPageChange[]> {
  const db = await createSupabaseServerClient()
  let q = db
    .from("wp_changes")
    .select(
      "id, wp_id, fields, before, after, status, error, created_at, reverts_change_id, reverted_by_change_id, actor:team_members!wp_changes_actor_id_fkey(full_name, email)",
    )
    .eq("connection_id", connectionId)
    .eq("kind", "seo")
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 100)
  if (opts.wpId) q = q.eq("wp_id", opts.wpId)
  const { data } = await q
  const rows = data ?? []
  const ids = [...new Set(rows.map((r) => r.wp_id))]
  const { data: pages } = ids.length
    ? await db
        .from("wp_pages")
        .select("wp_id, title, url")
        .eq("connection_id", connectionId)
        .in("wp_id", ids)
    : { data: [] }
  const byId = new Map((pages ?? []).map((p) => [p.wp_id, p]))
  return rows.map((r) => {
    const actor = r.actor as { full_name: string | null; email: string } | null
    const page = byId.get(r.wp_id)
    return {
      id: r.id,
      wpId: r.wp_id,
      pageTitle: page?.title ?? null,
      pageUrl: page?.url ?? null,
      fields: Object.keys(obj(r.fields) ?? {}),
      before: obj(r.before),
      after: obj(r.after),
      status: r.status as OnPageChange["status"],
      error: r.error,
      actor: actor ? actor.full_name || actor.email.split("@")[0] : null,
      createdAt: r.created_at,
      isUndo: r.reverts_change_id !== null,
      undone: r.reverted_by_change_id !== null,
    }
  })
}

/** The client's tracked keywords, offered as focus keywords. */
export async function getTrackedKeywords(clientId: string): Promise<string[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("keywords")
    .select("phrase")
    .eq("client_id", clientId)
    .eq("tracked", true)
    .is("archived_at", null)
    .order("phrase")
    .limit(200)
  return (data ?? []).map((k) => k.phrase)
}
