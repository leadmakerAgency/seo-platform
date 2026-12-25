import { NextResponse } from "next/server"

import { cleanInlineImages, publishApprovedPosts, refreshBestTimes, sendApprovalReminders, syncPostMetrics } from "@/features/content/jobs"
import { checkInFlight, recoverLostSends } from "@/features/content/server"
import { checkGitSites } from "@/features/content/site-sync/git"
import { checkConnectorSites, checkZernioSites } from "@/features/content/site-sync/wordpress"
import { checkGitDeploy } from "@/features/git-sites/deploy"
import { runGitSend } from "@/features/git-sites/publish"
import { checkGitConnection } from "@/features/git-sites/server"
import { checkWpConnection } from "@/features/wp-connector/server"
import { sendDueWpArticles } from "@/features/wp-connector/article"
import { runConnectorJobs } from "@/features/wp-connector/sync"
import type { Db } from "@/lib/dataforseo/client"
import { hasZernioApiKey } from "@/lib/env.server"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

/**
 * Every 5 minutes, called by pg_cron (migration 0068) with a bearer token only the database
 * knows (docs/plans/git-cms/06-pipeline.md):
 * 1. Git-site articles whose scheduled time has come are committed (static sites hide future
 *    posts until the next build, so nothing is committed early);
 * 2. builds of recent commits are checked until the post is live (or failed);
 * 3. once a day, each Git site's connection is checked;
 * 4. LeadMaker Connector articles whose scheduled time has come are sent (docs/plans/wp-connector/07);
 * 5. LeadMaker Connector sites: the daily health check and due page syncs (docs/plans/wp-connector/04).
 * In between, published articles are checked against their sites (docs/plans/site-sync): Git sites
 * every time, WordPress once an hour (Connector) or a day (Zernio).
 * Social posts Zernio hasn't finished are asked about on every run (docs/plans/content/07-sync.md).
 * Each part has a time budget so one run stays well under a minute.
 */
export const maxDuration = 60

const BUDGET_MS = 50_000

export async function POST(request: Request) {
  if (!hasSupabaseSecretKey()) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const token = /^Bearer\s+([A-Za-z0-9]{16,200})$/.exec(request.headers.get("authorization") ?? "")?.[1]
  const db = createSupabaseAdminClient() as unknown as Db
  const { data: valid } = token ? await db.rpc("verify_content_cron_token", { p_token: token }) : { data: false }
  if (!valid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const started = Date.now()
  const left = () => BUDGET_MS - (Date.now() - started)
  const out = { published: 0, failed: 0, checked: 0, live: 0, sites: 0, wpArticles: 0, wpChecked: 0, wpSynced: 0, siteChecks: 0, siteChanges: 0 }

  // 1. Due scheduled articles (oldest first).
  const { data: due } = await db
    .from("content_articles")
    .select("id")
    .eq("site_kind", "git")
    .eq("status", "scheduled")
    .lte("publish_at", new Date().toISOString())
    .order("publish_at", { ascending: true })
    .limit(10)
  for (const a of due ?? []) {
    if (left() < 15_000) break
    const { data: claim } = await db.rpc("content_claim_send", { p_kind: "article", p_id: a.id })
    const c = claim as { ok: boolean; version: number | null } | null
    if (!c?.ok || !c.version) continue
    const r = await runGitSend(db, a.id, { mode: "scheduled", version: c.version, actor: null }).catch((error) => {
      console.error("[git-sites] scheduled send failed", error)
      return null
    })
    if (r?.ok) out.published++
    else out.failed++
  }

  // 2. Builds waiting to go live.
  const { data: deploying } = await db
    .from("content_articles")
    .select("id")
    .eq("site_kind", "git")
    .in("git_deploy_state", ["waiting", "building"])
    .order("git_committed_at", { ascending: true })
    .limit(20)
  for (const a of deploying ?? []) {
    if (left() < 8_000) break
    const r = await checkGitDeploy(db, a.id).catch(() => "skipped" as const)
    out.checked++
    if (r === "live") out.live++
  }

  // 2b. Social posts handed to Zernio and not finished: Instagram, TikTok and YouTube finish after
  //     Zernio answers. Never left to webhooks alone (docs/plans/content/07-sync.md).
  const social = { checked: 0, finished: 0, failed: 0, recovered: 0, stuck: null as unknown }
  if (hasZernioApiKey() && left() > 20_000) {
    const spare = () => left() - 18_000
    Object.assign(
      social,
      await checkInFlight(db, { left: spare }).catch((error) => {
        console.error("[content] checking unfinished posts failed", error)
        return {}
      }),
    )
    social.recovered = await recoverLostSends(db, { left: spare }).catch((error) => {
      console.error("[content] looking for lost sends failed", error)
      return 0
    })
  }
  const { data: stuck, error: stuckError } = await db.rpc("content_flag_stuck_posts")
  if (stuckError) console.error("[content] flagging stuck posts failed", stuckError.message)
  else social.stuck = stuck

  // Are the published articles still on the Git sites? One small request per site.
  const addChecks = (r: { sites: number; changed: number }) => {
    out.siteChecks += r.sites
    out.siteChanges += r.changed
  }
  if (left() > 20_000) {
    addChecks(
      await checkGitSites(db, () => left() - 20_000).catch((error) => {
        console.error("[site-sync] git sites failed", error)
        return { sites: 0, changed: 0 }
      }),
    )
  }

  // 3. Daily connection health (a few per run).
  const { data: sites } = await db
    .from("git_connections")
    .select("id")
    .in("status", ["connected", "needs_attention"])
    .or(`last_checked_at.is.null,last_checked_at.lt.${new Date(Date.now() - 24 * 3600_000).toISOString()}`)
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .limit(5)
  for (const s of sites ?? []) {
    if (left() < 8_000) break
    await checkGitConnection(db, s.id).catch(() => null)
    out.sites++
  }

  // 4. LeadMaker Connector articles whose scheduled time has come (WordPress never holds them).
  if (left() > 15_000) {
    out.wpArticles = await sendDueWpArticles(db, left() - 10_000).catch((error) => {
      console.error("[wp-connector] due articles failed", error)
      return 0
    })
  }

  // 5. Connector sites: health, then page syncs (whatever budget is left).
  if (left() > 20_000) {
    const wp = await runConnectorJobs(db, left() - 5_000, (id) => checkWpConnection(db, id)).catch((error) => {
      console.error("[wp-connector] jobs failed", error)
      return { checked: 0, synced: 0 }
    })
    out.wpChecked = wp.checked
    out.wpSynced = wp.synced
  }

  // The same question for WordPress, after the page syncs (they may have brought news).
  for (const check of [checkConnectorSites, checkZernioSites]) {
    if (left() < 15_000) break
    addChecks(
      await check(db, () => left() - 12_000).catch((error) => {
        console.error("[site-sync] WordPress sites failed", error)
        return { sites: 0, changed: 0 }
      }),
    )
  }

  // 6. Content upgrade (docs/plans/content-upgrade/): approved posts whose time has come are
  //    published, clients who haven't answered get one reminder, and once an hour the results of
  //    recent posts and (weekly per client) the best posting times are read from Zernio.
  const upgrade = { approved: 0, approvedFailed: 0, reminders: 0, results: 0, bestTimes: 0, unusedImages: 0 }
  if (left() > 20_000) {
    const r = await publishApprovedPosts(db, left).catch((error) => {
      console.error("[content] approved posts failed", error)
      return { published: 0, failed: 0 }
    })
    upgrade.approved = r.published
    upgrade.approvedFailed = r.failed
  }
  const minute = new Date().getUTCMinutes()
  if (minute < 5) {
    // Deleted on the site 30 days ago and nobody wanted it back.
    const { error } = await db.rpc("content_articles_expire")
    if (error) console.error("[site-sync] removing old articles failed", error.message)
  }
  if (minute < 5 && left() > 12_000) {
    upgrade.reminders = await sendApprovalReminders(db, new URL(request.url).origin, left).catch(() => 0)
    const m = await syncPostMetrics(db, { left }).catch((error) => {
      console.error("[content] results sync failed", error)
      return { posts: 0, stored: 0, stopped: null }
    })
    upgrade.results = m.stored
    if (left() > 10_000) upgrade.bestTimes = await refreshBestTimes(db, { left }).catch(() => 0)
    // Once a day: images inside article bodies that nothing uses (listed; removed only when switched on).
    if (new Date().getUTCHours() === 9 && left() > 10_000) {
      upgrade.unusedImages = (await cleanInlineImages(db, { left }).catch(() => ({ unused: 0, removed: 0, dryRun: true }))).unused
    }
  }

  // Old one-time connect states.
  await db.from("git_connect_attempts").delete().lt("expires_at", new Date(Date.now() - 7 * 24 * 3600_000).toISOString())

  return NextResponse.json({ ok: true, ...out, ...upgrade, social, ms: Date.now() - started })
}
