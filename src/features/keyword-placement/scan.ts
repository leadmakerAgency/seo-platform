import "server-only"

import { createHash } from "node:crypto"

import { checkArticleSite } from "@/features/content/site-sync/check"
import { callConnection } from "@/features/wp-connector/server"
import type { Db } from "@/lib/dataforseo/client"
import { readArticle, readHtml } from "@/lib/keyword-match/html"
import { compileKeywords, type CompiledKeyword } from "@/lib/keyword-match/match"
import { emptyPageText, matchPage, onlyInbound, type Hit, type PageText } from "@/lib/keyword-match/zones"
import type { Json } from "@/lib/supabase/database.types"
import { BOT, siteGet } from "./fetch"
import { bareHost, cleanUrl, isHome, kindOf, parseRobots, parseSitemap, skipReason, urlKey, type Robots } from "./urls"

/**
 * The keyword placement job (docs/plans/keyword-placement/00-plan.md, section 7). In order:
 * 1. articles that changed are matched; 2. clients whose keywords changed are matched again from
 * the stored text; 3. clients with pages due are read, one request a second per site.
 * Everything is resumable: each page is stored as it is read, and a stopped worker's client is
 * free again after 3 minutes. Costs nothing: plain web requests, no DataForSEO, no Claude.
 */

type Keywords = { compiled: CompiledKeyword[]; lang: string }

const HOUR = 3600_000
const MAX_LISTED = 20_000
const MAX_SITEMAPS = 60
/** After this many refusals in a row the site is left alone until its next scan. */
const BLOCKED_IN_A_ROW = 5

const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString()
const json = (v: unknown) => v as Json

async function loadKeywords(db: Db, clientId: string): Promise<Keywords> {
  const [{ data: rows }, { data: home }] = await Promise.all([
    db.from("keywords").select("id, phrase").eq("client_id", clientId).eq("tracked", true).is("archived_at", null).limit(1000),
    db.from("rank_markets").select("language_code").eq("client_id", clientId).eq("is_home", true).is("archived_at", null).maybeSingle(),
  ])
  const lang = home?.language_code ?? "en"
  return { compiled: compileKeywords(rows ?? [], lang), lang }
}

const toRows = (hits: Hit[]) =>
  hits
    .filter((h) => !onlyInbound(h))
    .map((h) => ({ keyword_id: h.keywordId, level: h.level, exact: h.exact, close: h.close, zones: h.zones, early: h.early, quotes: h.quotes }))

// ---------------------------------------------------------------------------
// 1. Articles written in the app
// ---------------------------------------------------------------------------

const ARTICLE_COLUMNS = "id, client_id, title, slug, seo_title, meta_description, body_html, status, wp_url, live_url"
type ArticleRow = {
  id: string
  client_id: string
  title: string
  slug: string | null
  seo_title: string | null
  meta_description: string | null
  body_html: string
  status: string
  wp_url: string | null
  live_url: string | null
}

async function matchArticle(db: Db, a: ArticleRow, k: Keywords, queuedAt: string | null) {
  const page = readArticle({ title: a.title, seoTitle: a.seo_title, meta: a.meta_description, bodyHtml: a.body_html })
  const hits = k.compiled.length ? matchPage(page, k.compiled, { path: a.slug, lang: k.lang }) : []
  const { error } = await db.rpc("keyword_article_store", {
    p_article_id: a.id,
    p_hits: json(toRows(hits)),
    ...(queuedAt ? { p_queued_at: queuedAt } : {}),
  })
  if (error) throw new Error(`Storing an article's keywords failed: ${error.message}`)
}

/** Articles saved, published or moved since they were last matched. */
async function runArticles(db: Db, left: () => number, clientId?: string): Promise<number> {
  let q = db.from("keyword_article_queue").select("article_id, client_id, queued_at").order("queued_at").limit(50)
  if (clientId) q = q.eq("client_id", clientId)
  const { data: queue } = await q
  if (!queue?.length) return 0
  const { data: rows } = await db.from("content_articles").select(ARTICLE_COLUMNS).in("id", queue.map((r) => r.article_id))
  const articles = new Map((rows ?? []).map((r) => [r.id, r as ArticleRow]))
  const keywords = new Map<string, Keywords>()
  let n = 0
  for (const item of queue) {
    if (left() < 2000) break
    const a = articles.get(item.article_id)
    if (!a) continue
    if (!keywords.has(a.client_id)) keywords.set(a.client_id, await loadKeywords(db, a.client_id))
    await matchArticle(db, a, keywords.get(a.client_id)!, item.queued_at)
    await pageOfArticle(db, a)
    n++
  }
  return n
}

/** A published article is a page of the site: known right away, read a minute later. */
async function pageOfArticle(db: Db, a: ArticleRow) {
  const url = a.status === "published" ? cleanUrl(a.wp_url ?? a.live_url ?? "") : null
  if (!url) return
  const site = await loadSite(db, a.client_id)
  if (!site.hosts.has(bareHost(url.hostname))) return
  const { error } = await db.from("site_pages").upsert(
    {
      client_id: a.client_id,
      url: url.href,
      url_key: urlKey(url),
      path: url.pathname,
      kind: "post",
      article_id: a.id,
      next_read_at: new Date(Date.now() + 60_000).toISOString(),
    },
    { onConflict: "client_id,url_key" },
  )
  if (error) console.error("[keyword-placement] linking an article to its page failed", error.message)
}

// ---------------------------------------------------------------------------
// 2. Matching stored text again
// ---------------------------------------------------------------------------

type StoredLink = { to: string; text: string }

/** Clickable text of links, by the page they lead to: what other pages of the site call it. */
async function loadInbound(db: Db, clientId: string): Promise<Map<string, { from: string; text: string }[]>> {
  const map = new Map<string, { from: string; text: string }[]>()
  for (let from = 0; ; from += 500) {
    const { data } = await db.from("site_page_texts").select("page_id, links").eq("client_id", clientId).order("page_id").range(from, from + 499)
    for (const row of data ?? []) {
      for (const l of (Array.isArray(row.links) ? row.links : []) as StoredLink[]) {
        const list = map.get(l.to) ?? []
        if (list.length < 200) list.push({ from: row.page_id, text: l.text })
        map.set(l.to, list)
      }
    }
    if ((data?.length ?? 0) < 500) return map
  }
}
const inboundOf = (map: Map<string, { from: string; text: string }[]>, key: string, pageId: string) =>
  (map.get(key) ?? []).filter((l) => l.from !== pageId).map((l) => l.text)

async function runRematch(db: Db, clientId?: string): Promise<boolean> {
  const { data } = await db.rpc("site_rematch_claim", clientId ? { p_client_id: clientId } : {})
  const job = data as { client_id: string; rematch_at: string } | null
  if (!job) return false
  const [k, inbound] = await Promise.all([loadKeywords(db, job.client_id), loadInbound(db, job.client_id)])

  const BATCH = 40
  for (let last = ""; ; ) {
    let q = db.from("site_page_texts").select("page_id, zones, page:site_pages!inner(path, url_key)").eq("client_id", job.client_id).order("page_id").limit(BATCH)
    if (last) q = q.gt("page_id", last)
    const { data: rows, error } = await q
    if (error) throw new Error(`Loading page text failed: ${error.message}`)
    if (!rows?.length) break
    last = rows[rows.length - 1].page_id
    const items = rows.map((r) => {
      const page = { ...emptyPageText(), ...(r.zones as unknown as Partial<PageText>) }
      const hits = k.compiled.length ? matchPage(page, k.compiled, { path: r.page.path, lang: k.lang, inbound: inboundOf(inbound, r.page.url_key, r.page_id) }) : []
      return { page_id: r.page_id, hits: toRows(hits) }
    })
    const { error: e } = await db.rpc("site_rematch_store", { p_client_id: job.client_id, p_items: json(items) })
    if (e) throw new Error(`Storing matches failed: ${e.message}`)
    if (rows.length < BATCH) break
  }
  for (let last = ""; ; ) {
    let q = db.from("content_articles").select(ARTICLE_COLUMNS).eq("client_id", job.client_id).order("id").limit(BATCH)
    if (last) q = q.gt("id", last)
    const { data: rows } = await q
    for (const a of rows ?? []) await matchArticle(db, a as ArticleRow, k, null)
    if ((rows?.length ?? 0) < BATCH) break
    last = rows![rows!.length - 1].id
  }
  await db.rpc("site_rematch_done", { p_client_id: job.client_id, p_rematch_at: job.rematch_at })
  return true
}

// ---------------------------------------------------------------------------
// 3. Finding and reading the site's pages
// ---------------------------------------------------------------------------

type Claim = {
  client_id: string
  website: string
  lock: string
  page_limit: number
  skip_patterns: string[]
  extra_sitemaps: string[]
  run: { id: string; state: "queued" | "reading"; attempts: number } | null
}

type Site = { hosts: Set<string>; wp: { id: string; home: string }[] }

/** The client's own domain and its connected sites' domains: the only places that are read. */
export async function loadSite(db: Db, clientId: string, website?: string | null): Promise<Site> {
  const [{ data: wp }, { data: git }, { data: c }] = await Promise.all([
    db.from("wp_connections").select("id, home_url, status").eq("client_id", clientId),
    db.from("git_connections").select("site_url, status").eq("client_id", clientId),
    website === undefined ? db.from("clients").select("website").eq("id", clientId).maybeSingle() : Promise.resolve({ data: { website } }),
  ])
  const hosts = new Set<string>()
  const add = (u: string | null | undefined) => {
    const url = u ? cleanUrl(/^https?:\/\//i.test(u) ? u : `https://${u}`) : null
    if (url) hosts.add(bareHost(url.hostname))
  }
  add(c?.website)
  const live = (wp ?? []).filter((w) => w.status !== "removed")
  for (const w of live) add(w.home_url)
  for (const g of git ?? []) if (g.status !== "removed") add(g.site_url)
  return { hosts, wp: live.map((w) => ({ id: w.id, home: w.home_url })) }
}

type Found = {
  url: string
  url_key: string
  path: string
  kind: "home" | "page" | "post" | "other"
  sources: string[]
  priority: number
  lastmod: number
  article_id: string | null
  wp_connection_id: string | null
  wp_id: number | null
}

async function knownPages(db: Db, clientId: string) {
  const out: { id: string; url: string; url_key: string; sources: string[]; article_id: string | null }[] = []
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from("site_pages").select("id, url, url_key, sources, article_id").eq("client_id", clientId).order("id").range(from, from + 999)
    out.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) return out
  }
}

/** "Still working": the client stays ours for another 3 minutes. */
const beat = (db: Db, claim: Claim) =>
  db.from("site_scan_settings").update({ locked_at: new Date().toISOString() }).eq("client_id", claim.client_id).eq("lock_id", claim.lock)

async function readRobots(origin: string, hosts: Set<string>): Promise<Robots> {
  const r = await siteGet(`${origin}/robots.txt`, hosts, { accept: "any" })
  // No file, or something that isn't one, allows everything.
  return parseRobots(r.kind === "ok" && !/<html/i.test(r.body.slice(0, 500)) ? r.body : "", BOT)
}

/** Lists the site's pages, best sources first. Returns a problem when the site can't be reached. */
async function findPages(db: Db, claim: Claim, site: Site): Promise<{ problem: "unreachable" | "blocked" | "robots" | null; pages: Found[]; remove: string[]; leftOut: number }> {
  const { hosts } = site
  const root = cleanUrl(/^https?:\/\//i.test(claim.website) ? claim.website : `https://${claim.website}`)!
  const home = await siteGet(root.origin, hosts)
  if (home.kind === "error" || home.kind === "gone" || home.kind === "away") return { problem: "unreachable", pages: [], remove: [], leftOut: 0 }
  const origin = home.kind === "ok" ? new URL(home.url).origin : root.origin
  const robots = await readRobots(origin, hosts)

  const found = new Map<string, Found>()
  const add = (raw: string, source: string, priority: number, extra: Partial<Found> = {}, keepQuery = false) => {
    const u = cleanUrl(raw, origin)
    if (!u || found.size >= MAX_LISTED) return
    const why = skipReason(u, hosts, claim.skip_patterns)
    if (why && !(keepQuery && why === "query")) return
    const key = urlKey(u)
    const old = found.get(key)
    if (old) {
      if (!old.sources.includes(source)) old.sources.push(source)
      old.priority = Math.min(old.priority, priority)
      old.lastmod = Math.max(old.lastmod, extra.lastmod ?? 0)
      old.article_id ??= extra.article_id ?? null
      old.wp_connection_id ??= extra.wp_connection_id ?? null
      old.wp_id ??= extra.wp_id ?? null
      if (extra.kind && old.kind !== "home") old.kind = extra.kind
      return
    }
    const kind = isHome(u) ? "home" : (extra.kind ?? kindOf(u))
    found.set(key, {
      url: u.href, url_key: key, path: u.pathname, kind, sources: [source], priority: kind === "home" ? 0 : priority,
      lastmod: extra.lastmod ?? 0, article_id: extra.article_id ?? null, wp_connection_id: extra.wp_connection_id ?? null, wp_id: extra.wp_id ?? null,
    })
  }

  add(origin, "home", 0)

  // Sitemaps: the ones robots.txt names, else the usual places. Indexes two levels deep.
  const tried = new Set<string>()
  let listed = 0
  const readSitemap = async (url: string, depth: number): Promise<boolean> => {
    const u = cleanUrl(url, origin)
    if (!u || tried.has(u.href) || tried.size >= MAX_SITEMAPS) return false
    tried.add(u.href)
    const r = await siteGet(u.href, hosts, { accept: "any" })
    if (tried.size % 5 === 0) await beat(db, claim)
    if (r.kind !== "ok") return false
    const map = parseSitemap(r.body)
    if (map.index) {
      if (depth >= 2) return false
      for (const e of map.entries) if (listed < MAX_LISTED) await readSitemap(e.url, depth + 1)
      return map.entries.length > 0
    }
    for (const e of map.entries) {
      listed++
      add(e.url, "sitemap", 100, { lastmod: e.lastmod ?? 0 })
    }
    return map.entries.length > 0
  }
  for (const s of [...claim.extra_sitemaps, ...robots.sitemaps]) await readSitemap(s, 0)
  if (!listed) {
    for (const p of ["/sitemap.xml", "/sitemap_index.xml", "/sitemap-index.xml", "/wp-sitemap.xml"]) {
      if (await readSitemap(`${origin}${p}`, 0)) break
    }
  }

  // The pages the home page links to (its menu first), and one step further without a sitemap.
  const links = home.kind === "ok" ? readHtml(home.body, home.url).head.allLinks : []
  for (const l of links) add(l, "link", 30)
  await beat(db, claim)
  if (!listed) {
    for (const p of [...found.values()].filter((f) => f.kind !== "home").slice(0, 30)) {
      if (!robots.allows(p.path)) continue
      const r = await siteGet(p.url, hosts)
      if (r.kind === "ok") for (const l of readHtml(r.body, r.url).head.allLinks) add(l, "link", 80)
    }
  }

  for (const w of site.wp) {
    for (let from = 0; ; from += 1000) {
      const { data } = await db.from("wp_pages").select("wp_id, url, type, in_menu, modified_at").eq("connection_id", w.id).eq("status", "publish").is("deleted_at", null).order("wp_id").range(from, from + 999)
      for (const p of data ?? []) {
        if (!p.url) continue
        add(p.url, "connector", p.in_menu ? 30 : 90, {
          kind: p.type === "page" ? "page" : p.type === "post" ? "post" : "other",
          wp_connection_id: w.id, wp_id: p.wp_id, lastmod: p.modified_at ? Date.parse(p.modified_at) : 0,
        })
      }
      if ((data?.length ?? 0) < 1000) break
    }
  }

  const [{ data: articles }, { data: ranked }, existing, { data: targets }] = await Promise.all([
    db.from("content_articles").select("id, wp_url, live_url").eq("client_id", claim.client_id).eq("status", "published").limit(1000),
    db.from("keyword_ranks").select("url").eq("client_id", claim.client_id).in("engine", ["google", "bing"]).not("url", "is", null).limit(1000),
    knownPages(db, claim.client_id),
    db.from("keywords").select("target_page_id").eq("client_id", claim.client_id).not("target_page_id", "is", null),
  ])
  for (const a of articles ?? []) {
    const u = a.wp_url ?? a.live_url
    if (u) add(u, "article", 20, { kind: "post", article_id: a.id }, true)
  }
  for (const r of ranked ?? []) if (r.url) add(r.url, "ranking", 20)

  // Pages people chose stay, whatever the rules say.
  const targetIds = new Set((targets ?? []).map((t) => t.target_page_id))
  const chosen = new Set<string>()
  for (const p of existing) {
    if (!p.sources.includes("manual") && !targetIds.has(p.id)) continue
    chosen.add(p.url_key)
    const f = found.get(p.url_key)
    if (f) f.priority = Math.min(f.priority, 5)
  }

  const order = [...found.values()].sort((a, b) => a.priority - b.priority || b.lastmod - a.lastmod || a.path.localeCompare(b.path))
  const pages = order.slice(0, claim.page_limit)
  const keep = new Set(pages.map((p) => p.url_key))
  const remove = existing
    .filter((p) => {
      if (keep.has(p.url_key) || chosen.has(p.url_key) || p.article_id) return false
      if (found.has(p.url_key)) return true // over the limit now
      const u = cleanUrl(p.url)
      return !u || skipReason(u, hosts, claim.skip_patterns) !== null // left out by the rules now
    })
    .map((p) => p.id)

  const problem = home.kind === "blocked" && !listed ? "blocked" : !robots.allows("/") ? "robots" : null
  return { problem, pages, remove, leftOut: order.length - pages.length }
}

type PageRow = {
  id: string
  url: string
  url_key: string
  path: string
  fingerprint: string | null
  etag: string | null
  last_modified: string | null
  failures: number
  last_read_at: string | null
  wp_connection_id: string | null
  wp_id: number | null
  article_id: string | null
}

type ReadOutcome = "read" | "changed" | "failed" | "blocked"

async function readPage(
  db: Db,
  clientId: string,
  row: PageRow,
  ctx: { hosts: Set<string>; robots: Robots; keywords: Keywords; inbound: Map<string, { from: string; text: string }[]> },
): Promise<ReadOutcome> {
  const store = async (p: Record<string, unknown>, page?: PageText) => {
    let zones: Record<string, unknown> | undefined
    let links: StoredLink[] | undefined
    let hits: ReturnType<typeof toRows> | undefined
    if (page) {
      const { links: all, ...rest } = page
      zones = rest
      links = all
        .map((l) => {
          const u = cleanUrl(l.href)
          return u && ctx.hosts.has(bareHost(u.hostname)) ? { to: urlKey(u), text: l.text } : null
        })
        .filter((l): l is StoredLink => l !== null && l.to !== row.url_key)
        .slice(0, 300)
      hits = toRows(matchPage(page, ctx.keywords.compiled, { path: row.path, lang: ctx.keywords.lang, inbound: inboundOf(ctx.inbound, row.url_key, row.id) }))
    }
    const { error } = await db.rpc("site_page_store", {
      p_page_id: row.id,
      p: json({ next_read_at: null, ...p }),
      ...(zones ? { p_zones: json(zones), p_links: json(links), p_hits: json(hits) } : {}),
    })
    if (error) throw new Error(`Storing a page failed: ${error.message}`)
  }
  /** Retried after an hour, then six, then with the next scan. */
  const retry = () => (row.failures === 0 ? inHours(1) : row.failures === 1 ? inHours(6) : null)

  if (!ctx.robots.allows(row.path)) {
    await store({ state: "robots" })
    return "failed"
  }

  const r = await siteGet(row.url, ctx.hosts, row.fingerprint ? { etag: row.etag, lastModified: row.last_modified } : {})
  if (r.kind === "same") {
    await store({ state: "ok", http_status: 304 })
    return "read"
  }
  if (r.kind === "gone") {
    // Twice in a row before a page counts as gone; a page never read is gone right away.
    const gone = row.failures >= 1 || !row.last_read_at
    await store({ state: gone ? "gone" : "error", http_status: r.status, failures: row.failures + 1, next_read_at: gone ? null : inHours(1) })
    // One of our articles: its own site check says whether it was removed (docs/plans/site-sync).
    if (row.article_id) await checkArticleSite(db, row.article_id).catch((e) => console.error("[keyword-placement] article check failed", e))
    return "failed"
  }
  if (r.kind === "away") {
    await store({ state: "moved", http_status: r.status })
    return "failed"
  }
  if (r.kind === "not_html") {
    await store({ state: "not_html", http_status: r.status })
    return "failed"
  }
  if (r.kind === "error") {
    await store({ state: "error", http_status: r.status, failures: row.failures + 1, next_read_at: retry() })
    return "failed"
  }

  if (r.kind === "ok") {
    const { page, head } = readHtml(r.body, r.url)
    // The page lives somewhere else on the site now: the row moves with it, or ends if that page is already listed.
    let key = urlKey(r.url)
    let url = r.url
    const canonical = head.canonical ? cleanUrl(head.canonical) : null
    // A canonical that sends every page to the home page is a mistake on the site, not a fact.
    if (canonical && ctx.hosts.has(bareHost(canonical.hostname)) && !(isHome(canonical) && !isHome(new URL(r.url)))) {
      if (urlKey(canonical) !== key) url = canonical.href
      key = urlKey(canonical)
    }
    if (key !== row.url_key) {
      const { data: other } = await db.from("site_pages").select("id").eq("client_id", clientId).eq("url_key", key).maybeSingle()
      if (other) {
        await store({ state: "moved", http_status: r.status, canonical_url: url })
        return "failed"
      }
      const { error } = await db.from("site_pages").update({ url, url_key: key, path: new URL(url).pathname }).eq("id", row.id)
      if (!error) Object.assign(row, { url, url_key: key, path: new URL(url).pathname })
    }
    if (!head.jsOnly) {
      const fingerprint = createHash("sha256").update(JSON.stringify(page)).digest("hex").slice(0, 32)
      const facts = { state: "ok", http_status: r.status, via: "web", etag: r.etag, last_modified: r.lastModified }
      if (fingerprint === row.fingerprint) {
        await store(facts)
        return "read"
      }
      await store(
        {
          ...facts, fingerprint, seo_title: page.seoTitle, meta_description: page.meta, h1: page.h1[0] ?? null, words: head.words,
          lang: head.lang, canonical_url: head.canonical, noindex: head.noindex || r.noindex, cut: head.cut,
          schema_types: head.schemaTypes,
        },
        page,
      )
      return "changed"
    }
  }

  // Blocked, or an empty JavaScript page: the Connector can hand over the text of normal WordPress pages.
  const viaPlugin = await readViaConnector(db, row)
  if (viaPlugin) {
    const fingerprint = createHash("sha256").update(JSON.stringify(viaPlugin.page)).digest("hex").slice(0, 32)
    const facts = { state: "ok", http_status: r.status, via: "connector" }
    if (fingerprint === row.fingerprint) {
      await store(facts)
      return "read"
    }
    await store(
      { ...facts, fingerprint, seo_title: viaPlugin.page.seoTitle, meta_description: viaPlugin.page.meta, h1: viaPlugin.page.h1[0] ?? null, words: viaPlugin.words, noindex: viaPlugin.noindex },
      viaPlugin.page,
    )
    return "changed"
  }
  await store({ state: r.kind === "blocked" ? "blocked" : "js_only", http_status: r.status, failures: row.failures + 1 })
  return r.kind === "blocked" ? "blocked" : "failed"
}

async function readViaConnector(db: Db, row: PageRow): Promise<{ page: PageText; words: number; noindex: boolean } | null> {
  if (!row.wp_connection_id || !row.wp_id) return null
  const { data: wp } = await db.from("wp_pages").select("title, seo_title, seo_description, noindex, builder, password_protected").eq("connection_id", row.wp_connection_id).eq("wp_id", row.wp_id).maybeSingle()
  if (!wp || wp.builder || wp.password_protected) return null
  const r = await callConnection<{ content_html?: string | null }>(db, row.wp_connection_id, "content.get", { id: row.wp_id }, { read: true, timeoutMs: 20_000 })
  if (!r.ok || typeof r.data.content_html !== "string") return null
  const html = r.data.content_html.replace(/\[\/?[a-z_][^\]]*\]/gi, " ")
  const page = readArticle({ title: wp.title, seoTitle: wp.seo_title, meta: wp.seo_description, bodyHtml: html })
  return { page, words: readHtml(`<main>${html}</main>`, row.url).head.words, noindex: wp.noindex }
}

async function runSite(db: Db, left: () => number, clientId?: string): Promise<boolean> {
  const { data } = await db.rpc("site_scan_claim", clientId ? { p_client_id: clientId } : {})
  const claim = data as unknown as Claim | null
  if (!claim) return false
  const run = claim.run
  const tally = { read: 0, changed: 0, failed: 0 }
  const release = (isDone: boolean, extra: Record<string, unknown> = {}) =>
    db.rpc("site_scan_release", { p_client_id: claim.client_id, p_lock: claim.lock, ...(run ? { p_run_id: run.id } : { p_run_id: null as unknown as string }), p_done: isDone, p: json({ ...tally, ...extra }) })

  try {
    if (run && run.attempts > 120) {
      await db.from("site_pages").update({ next_read_at: null }).eq("client_id", claim.client_id).lte("next_read_at", new Date().toISOString())
      await release(true, { error: "The scan took too long and was stopped." })
      return true
    }
    const site = await loadSite(db, claim.client_id, claim.website)
    if (run?.state === "queued") {
      const f = await findPages(db, claim, site)
      if (f.problem === "unreachable") {
        await release(true, { problem: "unreachable", error: "The website didn't answer." })
        return true
      }
      const { error } = await db.rpc("site_scan_found", { p_client_id: claim.client_id, p_run_id: run.id, p_pages: json(f.pages), p_remove: f.remove, p_left_out: f.leftOut })
      if (error) throw new Error(`Storing the page list failed: ${error.message}`)
    }

    const root = cleanUrl(/^https?:\/\//i.test(claim.website) ? claim.website : `https://${claim.website}`)!
    const [robots, keywords, inbound] = await Promise.all([readRobots(root.origin, site.hosts), loadKeywords(db, claim.client_id), loadInbound(db, claim.client_id)])
    const ctx = { hosts: site.hosts, robots, keywords, inbound }

    let blocked = 0
    while (left() > 12_000) {
      const { data: rows } = await db
        .from("site_pages")
        .select("id, url, url_key, path, fingerprint, etag, last_modified, failures, last_read_at, wp_connection_id, wp_id, article_id")
        .eq("client_id", claim.client_id).is("hidden_at", null).lte("next_read_at", new Date().toISOString())
        .order("priority").order("next_read_at").order("id").limit(25)
      if (!rows?.length) {
        if (run) await release(true, { problem: await siteProblem(db, claim.client_id) })
        else await release(false)
        return true
      }
      for (const row of rows as PageRow[]) {
        if (left() <= 12_000) break
        const out = await readPage(db, claim.client_id, row, ctx)
        blocked = out === "blocked" ? blocked + 1 : 0
        if (out === "failed" || out === "blocked") tally.failed++
        else tally.read++
        if (out === "changed") tally.changed++
        if (blocked >= BLOCKED_IN_A_ROW) {
          // The site refuses us: leave it alone until the next scan.
          await db.from("site_pages").update({ next_read_at: null }).eq("client_id", claim.client_id).not("next_read_at", "is", null)
          await release(Boolean(run), { problem: "blocked" })
          return true
        }
      }
    }
    await release(false)
    return true
  } catch (e) {
    console.error("[keyword-placement] reading a site failed", claim.client_id, e)
    await release(false)
    return true
  }
}

/** One word for the whole site when most of its pages can't be read. */
async function siteProblem(db: Db, clientId: string): Promise<string | null> {
  const { data } = await db.from("site_pages").select("state").eq("client_id", clientId).is("gone_at", null).is("hidden_at", null).limit(5000)
  const states = (data ?? []).map((r) => r.state)
  if (!states.length) return "no_pages"
  for (const s of ["blocked", "js_only", "robots"]) if (states.filter((x) => x === s).length > states.length / 2) return s
  return null
}

// ---------------------------------------------------------------------------

export type PlacementResult = { articles: number; rematched: number; sites: number }

/** One pass of the job. With `clientId`, only that client (right after something changed). */
export async function runKeywordPlacement(db: Db, budgetMs: number, clientId?: string): Promise<PlacementResult> {
  const end = Date.now() + budgetMs
  const left = () => end - Date.now()
  const out: PlacementResult = { articles: 0, rematched: 0, sites: 0 }
  out.articles = await runArticles(db, left, clientId)
  while (left() > 5000 && (await runRematch(db, clientId))) out.rematched++

  // Several sites side by side; each site still gets one request a second.
  const worker = async () => {
    for (let i = 0; i < 8 && left() > 15_000; i++) {
      if (!(await runSite(db, left, clientId))) return
      out.sites++
    }
  }
  await Promise.all(Array.from({ length: clientId ? 1 : 4 }, worker))
  // Scans that just finished leave one more match to do.
  while (left() > 5000 && (await runRematch(db, clientId))) out.rematched++
  return out
}
