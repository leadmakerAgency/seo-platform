import "server-only"

import type { Db } from "@/features/connections/sync"
import { contentInlineCleanupOn, hasZernioApiKey } from "@/lib/env.server"
import type { Json } from "@/lib/supabase/database.types"
import { ZernioError } from "@/lib/zernio/client"
import { getBestTimes, getPostAnalytics } from "@/lib/zernio/content"
import { sendApprovalEmail } from "./approval-email"
import { BLOCKED_PLATFORMS } from "./constants"
import { sendPostWith } from "./send-post"

/**
 * The content upgrade's background work, run from the content-publish job (every 5 minutes).
 * `db` is the service client. Everything here is safe to run again: each step picks only what
 * is due and marks it when done.
 */

// ---------------------------------------------------------------------------
// Client approval
// ---------------------------------------------------------------------------

/** Approved posts whose time has come are published. Unapproved ones are never sent (the database refuses). */
export async function publishApprovedPosts(db: Db, left: () => number): Promise<{ published: number; failed: number }> {
  const out = { published: 0, failed: 0 }
  const { data, error } = await db.rpc("content_approval_due")
  if (error) {
    console.error("[content] approval due check failed", error.message)
    return out
  }
  if (!hasZernioApiKey()) return out
  const ids = (((data ?? {}) as { posts?: unknown }).posts ?? []) as string[]
  for (const id of ids) {
    if (left() < 20_000) break
    const r = await sendPostWith(db, null, id, "now").catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) }))
    if (r.ok) out.published++
    else {
      out.failed++
      console.error("[content] publishing an approved post failed", id, r.error)
    }
  }
  return out
}

/** One reminder to clients who have not answered for two days. */
export async function sendApprovalReminders(db: Db, origin: string, left: () => number): Promise<number> {
  const { data, error } = await db.rpc("content_approval_reminders")
  if (error) {
    console.error("[content] approval reminders failed", error.message)
    return 0
  }
  let sent = 0
  for (const clientId of ((data ?? []) as string[]).slice(0, 20)) {
    if (left() < 10_000) break
    const r = await sendApprovalEmail(db, clientId, origin, { reminder: true })
    if (r.sent) sent++
  }
  return sent
}

// ---------------------------------------------------------------------------
// Post results
// ---------------------------------------------------------------------------

const METRIC_KEYS = ["impressions", "reach", "likes", "comments", "shares", "saves", "clicks", "views"] as const

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

/** Numbers out of one loosely shaped object ({ analytics: {...} }, { metrics: {...} } or flat). */
function metricsOf(o: Record<string, unknown> | null | undefined) {
  if (!o) return null
  const src = ((o.analytics ?? o.metrics ?? o) as Record<string, unknown>) ?? {}
  const row: Record<string, number | null> = {}
  let any = false
  for (const k of METRIC_KEYS) {
    row[k] = num(src[k])
    if (row[k] !== null) any = true
  }
  const rate = Number(src.engagementRate ?? src.engagement_rate)
  return any ? { ...row, engagement_rate: Number.isFinite(rate) && rate >= 0 ? Math.min(rate, 9999) : null } : null
}

const idOf = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "_id" in v ? String((v as { _id: unknown })._id) : null)

/**
 * Reads the results of recently published posts from Zernio and stores them per account.
 * A handful of calls a run, oldest first; never for X and never for Google Business (Google
 * gives no numbers per post). Stops quietly when the account has no analytics access.
 */
export async function syncPostMetrics(db: Db, opts: { budget?: number; left: () => number }): Promise<{ posts: number; stored: number; stopped: string | null }> {
  const out = { posts: 0, stored: 0, stopped: null as string | null }
  if (!hasZernioApiKey()) return out
  const since = new Date(Date.now() - 45 * 24 * 3600_000).toISOString()
  const { data: posts } = await db
    .from("content_posts")
    .select("id, zernio_post_id, published_at, targets:content_post_targets(id, platform, zernio_account_id, status, metrics:content_post_metrics(synced_at))")
    .in("status", ["published", "partial"])
    .not("zernio_post_id", "is", null)
    .gt("published_at", since)
    .order("published_at", { ascending: false })
    .limit(300)

  type T = { id: string; platform: string; zernio_account_id: string; status: string; metrics: { synced_at: string } | { synced_at: string }[] | null }
  const stale = Date.now() - 12 * 3600_000
  const due = (posts ?? [])
    .map((p) => {
      const targets = ((p.targets ?? []) as unknown as T[]).filter(
        (t) => t.status === "published" && !BLOCKED_PLATFORMS.has(t.platform) && t.platform !== "googlebusiness",
      )
      const last = Math.min(
        ...targets.map((t) => {
          const m = Array.isArray(t.metrics) ? t.metrics[0] : t.metrics
          return m ? Date.parse(m.synced_at) : 0
        }),
      )
      return { id: p.id, zernioId: p.zernio_post_id as string, targets, last }
    })
    .filter((p) => p.targets.length > 0 && p.last < stale)
    .sort((a, b) => a.last - b.last)
    .slice(0, opts.budget ?? 30)

  for (const p of due) {
    if (opts.left() < 8_000) break
    let answer: Record<string, unknown> | null
    try {
      answer = await getPostAnalytics(p.zernioId, p.targets.map((t) => t.platform))
    } catch (error) {
      if (error instanceof ZernioError && (error.status === 402 || error.status === 403)) {
        out.stopped = "Zernio says this account has no analytics access."
        break
      }
      // 202 = still syncing, 424 = failed everywhere, 404 = gone: try again another hour.
      continue
    }
    out.posts++
    if (!answer) continue
    const root = ((answer.post ?? answer.data ?? answer) as Record<string, unknown>) ?? {}
    const perPlatform = (root.platformAnalytics ?? root.platforms ?? root.accounts ?? null) as Record<string, unknown>[] | null
    const rows: Record<string, unknown>[] = []
    for (const t of p.targets) {
      const entry = Array.isArray(perPlatform)
        ? (perPlatform.find((e) => e.platform === t.platform && idOf(e.accountId) === t.zernio_account_id) ??
          perPlatform.find((e) => e.platform === t.platform))
        : null
      const m = metricsOf(entry ?? (p.targets.length === 1 ? root : null))
      if (m) rows.push({ target_id: t.id, ...m })
    }
    if (rows.length) {
      const { data: n, error } = await db.rpc("zernio_store_post_metrics", { p_rows: rows as unknown as Json })
      if (error) console.error("[content] storing post results failed", p.id, error.message)
      else out.stored += Number(n ?? 0)
    }
  }
  return out
}

/**
 * Best posting times per client, once a week: Zernio's slots (UTC, Monday first) turned into
 * the client's own time zone (Sunday first, like the calendar) and kept on content_settings.
 */
export async function refreshBestTimes(db: Db, opts: { limit?: number; left: () => number }): Promise<number> {
  if (!hasZernioApiKey()) return 0
  const { data: profiles } = await db.from("zernio_profiles").select("client_id, zernio_profile_id").limit(500)
  const ids = (profiles ?? []).map((p) => p.client_id)
  if (!ids.length) return 0
  const [{ data: settings }, { data: accounts }] = await Promise.all([
    db.from("content_settings").select("client_id, timezone, best_times_at").in("client_id", ids),
    db.from("social_accounts").select("client_id, platform").in("client_id", ids).eq("status", "connected"),
  ])
  const weekAgo = Date.now() - 7 * 24 * 3600_000
  const fresh = new Set((settings ?? []).filter((s) => s.best_times_at && Date.parse(s.best_times_at) > weekAgo).map((s) => s.client_id))
  let done = 0
  for (const p of (profiles ?? []).filter((x) => !fresh.has(x.client_id)).slice(0, opts.limit ?? 5)) {
    if (opts.left() < 8_000) break
    const platforms = (accounts ?? []).filter((a) => a.client_id === p.client_id).map((a) => a.platform as string)
    const tz = (settings ?? []).find((s) => s.client_id === p.client_id)?.timezone ?? "America/Phoenix"
    let best: { day: number; hour: number; score: number }[] = []
    try {
      const answer = await getBestTimes(p.zernio_profile_id, platforms)
      const slots = ((answer?.slots ?? (answer?.data as Record<string, unknown> | undefined)?.slots ?? []) as Record<string, unknown>[]) ?? []
      // Hours between the client's clock and UTC right now (whole hours are close enough for a suggestion).
      const local = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hour12: false }).format(new Date())) % 24
      const shift = local - new Date().getUTCHours()
      best = (Array.isArray(slots) ? slots : [])
        .map((s) => ({ dow: num(s.day_of_week ?? s.dayOfWeek), hour: num(s.hour), score: Number(s.avg_engagement ?? s.avgEngagement ?? 0), count: num(s.post_count ?? s.postCount) ?? 0 }))
        .filter((s) => s.dow !== null && s.dow <= 6 && s.hour !== null && s.hour <= 23 && s.count >= 2 && Number.isFinite(s.score))
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((s) => {
          const h = s.hour! + shift
          const dayShift = h < 0 ? -1 : h > 23 ? 1 : 0
          // Zernio: 0 = Monday. Ours: 0 = Sunday.
          return { day: (((s.dow! + 1 + dayShift) % 7) + 7) % 7, hour: ((h % 24) + 24) % 24, score: Math.round(s.score * 100) / 100 }
        })
    } catch (error) {
      if (error instanceof ZernioError && (error.status === 402 || error.status === 403)) return done
      continue
    }
    // Stored even when empty, so a client with too little history isn't asked again for a week.
    const { error } = await db.rpc("content_store_best_times", { p_client_id: p.client_id, p: best as unknown as Json })
    if (!error) done++
  }
  return done
}

// ---------------------------------------------------------------------------
// Images inside article bodies that nothing uses any more
// ---------------------------------------------------------------------------

/**
 * Lists (and, only with CONTENT_INLINE_CLEANUP=on, removes) images in the public
 * `content-inline` bucket that are older than 60 days and that no article body and no kept
 * version of this client mentions. Clients being deleted are skipped: the purge handles them.
 */
export async function cleanInlineImages(db: Db, opts: { left: () => number; max?: number }): Promise<{ unused: number; removed: number; dryRun: boolean }> {
  const out = { unused: 0, removed: 0, dryRun: !contentInlineCleanupOn() }
  const { data: folders } = await db.storage.from("content-inline").list("", { limit: 1000 })
  const clientIds = (folders ?? []).map((f) => f.name).filter((n) => /^[0-9a-f-]{36}$/i.test(n))
  if (!clientIds.length) return out
  const { data: alive } = await db.from("clients").select("id").in("id", clientIds).is("delete_after", null)
  const cutoff = Date.now() - 60 * 24 * 3600_000
  const max = opts.max ?? 200
  for (const c of alive ?? []) {
    if (opts.left() < 8_000 || out.unused >= max) break
    const { data: files } = await db.storage.from("content-inline").list(c.id, { limit: 1000 })
    const old = (files ?? []).filter((f) => f.created_at && Date.parse(f.created_at) < cutoff)
    if (!old.length) continue
    const [{ data: articles }, { data: versions }] = await Promise.all([
      db.from("content_articles").select("body_html").eq("client_id", c.id).limit(2000),
      db.from("content_versions").select("snapshot").eq("client_id", c.id).not("article_id", "is", null).limit(2000),
    ])
    const haystack =
      (articles ?? []).map((a) => a.body_html).join("\n") +
      (versions ?? []).map((v) => String(((v.snapshot ?? {}) as Record<string, unknown>).body_html ?? "")).join("\n")
    const unused = old.filter((f) => !haystack.includes(f.name)).slice(0, max - out.unused)
    out.unused += unused.length
    if (unused.length && !out.dryRun) {
      const { error } = await db.storage.from("content-inline").remove(unused.map((f) => `${c.id}/${f.name}`))
      if (error) console.error("[content] removing unused article images failed", c.id, error.message)
      else out.removed += unused.length
    }
  }
  if (out.unused) console.log(`[content] article images nothing uses: ${out.unused}${out.dryRun ? " (listed only; set CONTENT_INLINE_CLEANUP=on to remove)" : `, removed ${out.removed}`}`)
  return out
}
