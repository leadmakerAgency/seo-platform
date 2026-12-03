import "server-only"

import type { Db } from "@/lib/dataforseo/client"
import type { Json } from "@/lib/supabase/database.types"
import { cleanItem, type SiteSnapshot } from "./inventory"
import { pageIssues, sameIssues, type PageForIssues } from "./issues"
import { callConnection } from "./server"
import { isLocked, planSync, stateAfter, type SyncState } from "./sync-plan"

/**
 * Page inventory sync for connector sites (docs/plans/wp-connector/04-site-and-inventory.md).
 * content.list, 100 items a request (by ID, after the last one read) with a short pause between
 * requests, within a time and request budget; a sync that runs out of budget resumes on the
 * next run. After storing,
 * the issues of the whole site are recomputed (duplicates need every page).
 */

export type SyncResult = {
  ran: boolean
  mode: "full" | "incremental" | null
  stored: number
  requests: number
  done: boolean
  deleted: number
  issuesChanged: number
  error: string | null
}

const PER_PAGE = 100
const PAUSE_MS = 200
const STATUSES_FULL = ["publish", "draft", "future", "private", "pending"]
const STATUSES_INCREMENTAL = [...STATUSES_FULL, "trash"]

const none = (error: string | null = null): SyncResult => ({
  ran: false,
  mode: null,
  stored: 0,
  requests: 0,
  done: false,
  deleted: 0,
  issuesChanged: 0,
  error,
})

async function saveState(admin: Db, id: string, sync: SyncState) {
  await admin.rpc("wp_merge_detected", { p_id: id, p: { sync } as unknown as Json })
}

/**
 * One sync run. `want`: "auto" (cron: whatever is due), "incremental" (page view / Sync now,
 * at most every `minGapMs`), or "full".
 */
export async function syncConnection(
  admin: Db,
  id: string,
  opts: {
    want?: "auto" | "incremental" | "full"
    minGapMs?: number
    maxRequests?: number
    maxMs?: number
  } = {},
): Promise<SyncResult> {
  const started = Date.now()
  const maxRequests = opts.maxRequests ?? 50
  const maxMs = opts.maxMs ?? 40_000

  const { data: row } = await admin
    .from("wp_connections")
    .select("id, status, detected, scopes")
    .eq("id", id)
    .maybeSingle()
  if (!row || row.status === "removed") return none("Unknown site.")
  if (!row.scopes.includes("content.read")) return none("Reading is switched off on the site.")
  const detected = (row.detected ?? {}) as { sync?: SyncState; site?: SiteSnapshot }
  const state: SyncState = detected.sync ?? {}
  const now = new Date()
  if (isLocked(state, now)) return none(null)
  const plan = planSync(state, now, opts.want ?? "auto", opts.minGapMs)
  if (!plan) return none(null)

  await saveState(admin, id, { ...state, running_at: now.toISOString() })

  const result: SyncResult = { ...none(), ran: true, mode: plan.mode }
  let page = plan.page
  let afterId = plan.afterId
  let total: number | null = null
  let finished = false
  try {
    while (result.requests < maxRequests && Date.now() - started < maxMs) {
      const r = await callConnection<{
        items?: unknown[]
        total?: number
        last_id?: number
        more?: boolean
      }>(
        admin,
        id,
        "content.list",
        {
          types: ["page", "post"],
          status: plan.mode === "full" ? STATUSES_FULL : STATUSES_INCREMENTAL,
          after_id: afterId,
          per_page: PER_PAGE,
          ...(plan.since ? { modified_after: plan.since } : {}),
        },
        { read: true, timeoutMs: 30_000 },
      )
      result.requests++
      if (!r.ok) {
        result.error = r.message
        break
      }
      const rows = (r.data.items ?? []).map(cleanItem).filter((x) => x !== null)
      if (rows.length) {
        const { data: n, error } = await admin.rpc("store_wp_pages", {
          p_connection_id: id,
          p_rows: rows as unknown as Json,
        })
        if (error) {
          result.error = "Couldn't save the pages."
          break
        }
        result.stored += n ?? 0
      }
      total = typeof r.data.total === "number" ? r.data.total : total
      // "Finished" must be said, not assumed: a full sync marks the pages it didn't see as
      // deleted. And the cursor must move forward, or the answer can't be trusted.
      const lastId = Number.isInteger(r.data.last_id) ? (r.data.last_id as number) : null
      const unexpected =
        "The site sent an unexpected list of pages. Update the LeadMaker Connector."
      if (typeof r.data.more !== "boolean") {
        result.error = unexpected
        break
      }
      if (!r.data.more) {
        finished = true
        break
      }
      if (lastId === null || lastId <= afterId) {
        result.error = unexpected
        break
      }
      afterId = lastId
      page++
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    }

    if (finished && plan.mode === "full") {
      const { data: n } = await admin.rpc("finish_wp_full_sync", {
        p_connection_id: id,
        p_started_at: plan.startedAt,
      })
      result.deleted = n ?? 0
    }
    result.done = finished
    if (result.stored > 0 || result.deleted > 0) {
      result.issuesChanged = await recomputeIssues(
        admin,
        id,
        detected.site?.seo_plugin.supports_focus ?? false,
        detected.site?.seo_plugin.slug !== "other",
      )
    }
  } finally {
    const next = stateAfter(state, plan, {
      done: finished,
      nextPage: finished ? 1 : page,
      afterId: finished ? 0 : afterId,
      total,
      error: result.error,
    })
    // running_at is dropped (null removes the key).
    await saveState(admin, id, { ...next, running_at: undefined })
  }
  return result
}

/** Recomputes and stores the issues of every page of a connection. Returns how many changed. */
export async function recomputeIssues(
  admin: Db,
  id: string,
  supportsFocus: boolean,
  seoReadable = true,
): Promise<number> {
  type Row = {
    wp_id: number
    type: string
    status: string
    title: string
    seo_title: string | null
    seo_description: string | null
    seo_template: boolean
    focus_keyword: string | null
    noindex: boolean
    is_front_page: boolean
    is_posts_page: boolean
    in_menu: boolean
    word_count: number | null
    builder: string | null
    password_protected: boolean
    issues: string[]
  }
  const rows: Row[] = []
  for (let from = 0; from < 50_000; from += 1000) {
    const { data } = await admin
      .from("wp_pages")
      .select(
        "wp_id, type, status, title, seo_title, seo_description, seo_template, focus_keyword, noindex, is_front_page, is_posts_page, in_menu, word_count, builder, password_protected, issues",
      )
      .eq("connection_id", id)
      .is("deleted_at", null)
      .order("wp_id")
      .range(from, from + 999)
    rows.push(...((data ?? []) as Row[]))
    if (!data || data.length < 1000) break
  }

  const pages: PageForIssues[] = rows.map((r) => ({
    id: r.wp_id,
    type: r.type,
    status: r.status,
    title: r.title,
    seoTitle: r.seo_title,
    seoDescription: r.seo_description,
    seoTemplate: r.seo_template,
    focusKeyword: r.focus_keyword,
    noindex: r.noindex,
    isFrontPage: r.is_front_page,
    isPostsPage: r.is_posts_page,
    inMenu: r.in_menu,
    wordCount: r.word_count,
    builder: r.builder,
    passwordProtected: r.password_protected,
    deleted: false,
  }))
  const computed = pageIssues(pages, { supportsFocus, seoReadable })
  const changed = rows
    .map((r) => ({ id: r.wp_id, issues: computed.get(r.wp_id) ?? [] }))
    .filter((x, i) => !sameIssues(x.issues, rows[i].issues))

  for (let i = 0; i < changed.length; i += 500) {
    await admin.rpc("set_wp_page_issues", {
      p_connection_id: id,
      p_rows: changed.slice(i, i + 500) as unknown as Json,
    })
  }
  return changed.length
}

/**
 * Background work for connector sites, from the content-publish cron (every 5 minutes):
 * stuck changes are closed, then the daily health check, then due syncs (resumed full syncs first). Bounded by `budgetMs`.
 */
export async function runConnectorJobs(
  admin: Db,
  budgetMs: number,
  check: (id: string) => Promise<unknown>,
): Promise<{ checked: number; synced: number }> {
  const started = Date.now()
  const left = () => budgetMs - (Date.now() - started)
  const out = { checked: 0, synced: 0 }

  // SEO changes whose request never came back (the server stopped mid-way) become failed.
  await admin.rpc("expire_wp_changes").then(
    () => null,
    () => null,
  )

  const { data: stale } = await admin
    .from("wp_connections")
    .select("id")
    .in("status", ["connected", "needs_attention"])
    .or(
      `last_checked_at.is.null,last_checked_at.lt.${new Date(Date.now() - 24 * 3600_000).toISOString()}`,
    )
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .limit(5)
  for (const s of stale ?? []) {
    if (left() < 25_000) break
    await check(s.id).catch(() => null)
    out.checked++
  }

  const { data: sites } = await admin
    .from("wp_connections")
    .select("id, detected")
    .eq("status", "connected")
    .order("updated_at", { ascending: true })
    .limit(50)
  const now = new Date()
  const due = (sites ?? [])
    .map((s) => ({ id: s.id, state: ((s.detected ?? {}) as { sync?: SyncState }).sync ?? {} }))
    .filter((s) => !isLocked(s.state, now) && planSync(s.state, now) !== null)
    .sort(
      (a, b) =>
        Number(Boolean(b.state.page && b.state.page > 1)) -
        Number(Boolean(a.state.page && a.state.page > 1)),
    )
  for (const s of due) {
    if (left() < 15_000) break
    await syncConnection(admin, s.id, {
      want: "auto",
      maxMs: Math.min(30_000, left() - 10_000),
    }).catch((e) => {
      console.error("[wp-connector] sync failed", e)
    })
    out.synced++
  }
  return out
}
