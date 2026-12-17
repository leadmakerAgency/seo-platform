import "server-only"

import { callConnection } from "@/features/wp-connector/server"
import type { Db } from "@/lib/dataforseo/client"
import { hasZernioApiKey } from "@/lib/env.server"
import type { Json } from "@/lib/supabase/database.types"
import { ZernioError } from "@/lib/zernio/client"
import { getArticle, listBlogs } from "@/lib/zernio/content"
import { askFirst, confirmedMiss, decidePost, sameIds } from "./decide"
import { applySiteResult, type SiteCheck } from "./git"

/**
 * WordPress sites: are our published articles still there? (docs/plans/site-sync/00-plan.md.)
 * Connector sites list their posts (a request per 100), and a post missing from the list is asked
 * for by its ID before it counts as deleted. Through Zernio each article is read once a day.
 */

const HOUR = 3600_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()

type Row = {
  id: string
  client_id: string
  status: string
  live_url: string | null
  wp_url: string | null
  wp_post_id: number | null
  wp_article_id: string | null
  wp_blog_id: string | null
  wp_modified_gmt: string | null
  sending_at: string | null
  site_seen: string | null
  site_checked_at: string | null
  site_misses: number
  site_missed_at: string | null
  removed_at: string | null
  removed_how: string | null
  removed_from: Json | null
}
const COLUMNS =
  "id, client_id, status, live_url, wp_url, wp_post_id, wp_article_id, wp_blog_id, wp_modified_gmt, sending_at, site_seen, site_checked_at, site_misses, site_missed_at, removed_at, removed_how, removed_from"
const from = (a: Row) => (a.removed_from ?? {}) as { wp_post_id?: number; wp_article_id?: string; url?: string }
const sending = (a: Row) => Boolean(a.sending_at && Date.now() - Date.parse(a.sending_at) < 3 * 60_000)

/** Removes what's gone, or asks first when it's suspiciously many (or was asked already). */
async function settleGone(
  db: Db,
  kind: "wp_connector" | "wordpress",
  key: string,
  o: { gone: Row[]; read: Row[]; published: number; pending: string[]; confirmed?: boolean },
): Promise<number> {
  const next = askFirst({
    gone: o.gone.filter((a) => !a.removed_at).map((a) => a.id),
    read: o.read.map((a) => a.id),
    published: o.published,
    pending: o.pending,
    confirmed: Boolean(o.confirmed),
  })
  let changed = 0
  for (const a of o.gone) {
    if (next.ask.includes(a.id)) await applySiteResult(db, a.id, { kind: "miss" })
    else if (await applySiteResult(db, a.id, { kind: "gone" })) changed++
  }
  if (!sameIds(next.pending, o.pending)) await db.rpc("content_removals_pending", { p_kind: kind, p_connection_id: key, p_articles: next.pending })
  return changed
}

// ---------------------------------------------------------------------------
// LeadMaker Connector
// ---------------------------------------------------------------------------

type Item = { id: number; status: string | null; url: string | null; slug: string | null; modified_gmt: string | null }
const itemOf = (v: unknown): Item | null => {
  const r = v && typeof v === "object" ? (v as Record<string, unknown>) : {}
  const s = (x: unknown) => (typeof x === "string" && x ? x : null)
  return typeof r.id === "number" ? { id: r.id, status: s(r.status), url: s(r.url), slug: s(r.slug), modified_gmt: s(r.modified_gmt) } : null
}
const STATUSES = ["publish", "draft", "future", "private", "pending", "trash"]
const MAX_PAGES = 10

export async function checkConnectorArticles(db: Db, connectionId: string, opts: { confirmed?: boolean } = {}): Promise<SiteCheck> {
  const { data: c } = await db.from("wp_connections").select("id, status, pending_removals").eq("id", connectionId).maybeSingle()
  if (!c || c.status === "removed") return { ok: false, changed: 0, problem: "The WordPress site was disconnected." }
  const { data } = await db.from("content_articles").select(COLUMNS).eq("wp_connection_id", c.id).or("status.eq.published,removed_at.not.is.null").limit(1000)
  const idOf = (a: Row) => Number(a.wp_post_id ?? from(a).wp_post_id ?? 0)
  const rows = ((data ?? []) as unknown as Row[]).filter((a) => idOf(a) > 0 && !sending(a))
  const stamp = () => db.from("wp_connections").update({ posts_checked_at: new Date().toISOString() }).eq("id", c.id)
  if (!rows.length) {
    await stamp()
    return { ok: true, changed: 0, problem: null }
  }

  const ids = rows.map(idOf).sort((a, b) => a - b)
  const last = ids[ids.length - 1]
  const seen = new Map<number, Item>()
  let after = ids[0] - 1
  let reached = after
  for (let page = 0; page < MAX_PAGES && after < last; page++) {
    const r = await callConnection<{ items?: unknown[]; last_id?: number; more?: boolean }>(
      db, c.id, "content.list", { types: ["post"], status: STATUSES, after_id: after, per_page: 100 }, { read: true, timeoutMs: 30_000 },
    )
    // The site is down, blocked or switched reading off: nothing changes.
    if (!r.ok) return { ok: false, changed: 0, problem: r.message }
    for (const v of r.data.items ?? []) {
      const item = itemOf(v)
      if (item) seen.set(item.id, item)
    }
    const next = Number(r.data.last_id ?? 0)
    reached = r.data.more ? next : Number.MAX_SAFE_INTEGER
    if (!r.data.more || next <= after) break
    after = next
  }

  let changed = 0
  const gone: Row[] = []
  const apply = async (a: Row, p: Record<string, unknown>) => {
    if (await applySiteResult(db, a.id, p)) changed++
  }
  for (const a of rows) {
    const id = idOf(a)
    let item = seen.get(id) ?? null
    if (!item) {
      if (id > reached) continue // Beyond what was listed this time.
      const r = await callConnection(db, c.id, "content.get", { id }, { read: true, timeoutMs: 20_000 })
      if (!r.ok && r.code !== "not_found") continue
      item = r.ok ? itemOf(r.data) : null
      if (r.ok && !item) continue
    }
    const state = decidePost(item ? { found: true, status: item.status } : { found: false })
    if (state === "gone") gone.push(a)
    else if (state === "hidden") await apply(a, { kind: "hidden" })
    else if (state === "live") {
      const url = item!.url
      if (a.removed_at) await apply(a, { kind: "back", ...(url ? { url } : {}) })
      else if (url && a.live_url && url !== a.live_url) await apply(a, { kind: "moved", url, slug: item!.slug })
      else {
        const version = item!.modified_gmt
        const edited = Boolean(version && a.wp_modified_gmt && Math.abs(Date.parse(version) - Date.parse(a.wp_modified_gmt)) > 1000)
        if (!edited) await applySiteResult(db, a.id, { kind: "same" })
        else if (version === a.site_seen) await applySiteResult(db, a.id, { kind: "same", keep: true })
        else await apply(a, { kind: "changed", seen: version })
      }
    }
  }
  changed += await settleGone(db, "wp_connector", c.id, {
    gone, read: rows.filter((a) => idOf(a) <= reached), published: rows.filter((a) => !a.removed_at).length, pending: c.pending_removals, confirmed: opts.confirmed,
  })
  await stamp()
  return { ok: true, changed, problem: null }
}

/** The 5-minute job: sites not checked for an hour, and sites whose page list has news. */
export async function checkConnectorSites(db: Db, left: () => number): Promise<{ sites: number; changed: number }> {
  const out = { sites: 0, changed: 0 }
  const [{ data: due }, { data: news }] = await Promise.all([
    db
      .from("wp_connections")
      .select("id, client:clients!inner(delete_after)")
      .eq("status", "connected")
      .is("client.delete_after", null)
      .or(`posts_checked_at.is.null,posts_checked_at.lt.${ago(HOUR)}`)
      .order("posts_checked_at", { ascending: true, nullsFirst: true })
      .limit(50),
    db.from("content_articles").select("wp_connection_id").eq("site_kind", "wp_connector").is("site_checked_at", null).not("wp_connection_id", "is", null).or("status.eq.published,removed_at.not.is.null").limit(200),
  ])
  const { data: ready } = news?.length
    ? await db.from("wp_connections").select("id").eq("status", "connected").in("id", [...new Set(news.map((n) => n.wp_connection_id!))])
    : { data: [] }
  for (const id of new Set([...(ready ?? []), ...(due ?? [])].map((c) => c.id))) {
    if (left() <= 0) break
    const r = await checkConnectorArticles(db, id).catch((e) => {
      console.error("[site-sync] WordPress check failed", id, e)
      return null
    })
    // A site that doesn't answer waits its hour too, so it can't hold up the others.
    if (!r?.ok) await db.from("wp_connections").update({ posts_checked_at: new Date().toISOString() }).eq("id", id)
    out.sites++
    out.changed += r?.changed ?? 0
  }
  return out
}

// ---------------------------------------------------------------------------
// WordPress through Zernio
// ---------------------------------------------------------------------------

/** Reads a client's articles from WordPress (all of them, or one). "Not found" must come twice. */
export async function checkZernioArticles(
  db: Db,
  clientId: string,
  opts: { articleId?: string; confirmed?: boolean; due?: boolean } = {},
): Promise<SiteCheck> {
  if (!hasZernioApiKey()) return { ok: false, changed: 0, problem: "Zernio isn't set up." }
  const { data } = await db
    .from("content_articles")
    .select(`${COLUMNS}, account:social_accounts!content_articles_wp_account_id_fkey(zernio_account_id)`)
    .eq("client_id", clientId)
    .eq("site_kind", "wordpress")
    .or("status.eq.published,removed_at.not.is.null")
    .limit(1000)
  const all = ((data ?? []) as unknown as (Row & { account: { zernio_account_id: string } | null })[]).filter(
    (a) => a.account && a.wp_blog_id && (a.wp_article_id ?? from(a).wp_article_id) && !sending(a),
  )
  const old = (a: Row, ms: number) => !a.site_checked_at || Date.parse(a.site_checked_at) < Date.now() - ms
  const rows = all.filter((a) =>
    opts.articleId ? a.id === opts.articleId : opts.due ? old(a, a.site_misses ? 10 * 60_000 : 24 * HOUR) : true,
  )
  const blogs = new Map<string, boolean>()
  /** The blog itself answers, so "not found" is about the article. */
  const blogThere = async (account: string, blog: string) => {
    const key = `${account} ${blog}`
    if (!blogs.has(key)) blogs.set(key, await listBlogs(account).then((l) => l.some((b) => b.id === blog), () => false))
    return blogs.get(key)!
  }

  let changed = 0
  let problem: string | null = null
  const gone: Row[] = []
  const read: Row[] = []
  for (const a of rows) {
    const account = a.account!.zernio_account_id
    let answer: Parameters<typeof decidePost>[0]
    let url: string | null = null
    try {
      const got = await getArticle(account, a.wp_blog_id!, (a.wp_article_id ?? from(a).wp_article_id)!)
      answer = { found: true, status: got.status }
      url = got.url
    } catch (e) {
      if (!(e instanceof ZernioError) || e.status !== 404) {
        problem = "WordPress didn't answer. Try again in a few minutes."
        continue
      }
      if (!(await blogThere(account, a.wp_blog_id!))) continue
      if (!opts.confirmed && !a.removed_at && !confirmedMiss(a.site_misses, a.site_missed_at, Date.now())) {
        // Counted once per ten minutes; the next check decides.
        if (!a.site_misses) await applySiteResult(db, a.id, { kind: "miss" })
        continue
      }
      answer = { found: false }
    }
    read.push(a)
    const state = decidePost(answer)
    if (state === "gone") gone.push(a)
    else if (state === "hidden") changed += Number(await applySiteResult(db, a.id, { kind: "hidden" }))
    else if (state === "live") {
      if (a.removed_at) changed += Number(await applySiteResult(db, a.id, { kind: "back", ...(url ? { url } : {}) }))
      else await applySiteResult(db, a.id, { kind: "same" })
    }
  }
  const { data: settings } = await db.from("content_settings").select("pending_removals").eq("client_id", clientId).maybeSingle()
  changed += await settleGone(db, "wordpress", clientId, {
    gone,
    read,
    published: all.filter((a) => !a.removed_at).length,
    pending: settings?.pending_removals ?? [],
    confirmed: opts.confirmed,
  })
  return { ok: !problem, changed, problem }
}

/** The 5-minute job: clients with an article not read for a day, or one "not found" to confirm. */
export async function checkZernioSites(db: Db, left: () => number): Promise<{ sites: number; changed: number }> {
  const out = { sites: 0, changed: 0 }
  if (!hasZernioApiKey()) return out
  const { data } = await db
    .from("content_articles")
    .select("client_id, client:clients!inner(delete_after)")
    .eq("site_kind", "wordpress")
    .is("client.delete_after", null)
    .or("status.eq.published,removed_at.not.is.null")
    .or(`site_checked_at.is.null,site_checked_at.lt.${ago(24 * HOUR)},and(site_misses.gt.0,site_checked_at.lt.${ago(10 * 60_000)})`)
    .limit(500)
  for (const id of new Set((data ?? []).map((a) => a.client_id))) {
    if (left() <= 0) break
    const r = await checkZernioArticles(db, id, { due: true }).catch((e) => {
      console.error("[site-sync] Zernio check failed", id, e)
      return null
    })
    out.sites++
    out.changed += r?.changed ?? 0
  }
  return out
}
