import "server-only"

import type { ActionResult } from "@/features/tasks/schemas"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { runWpSend, type WpSendMode, type WpSendResult } from "./publish"

/**
 * The LeadMaker Connector side of the Content article actions (publish now, schedule, update,
 * unpublish, delete). content/actions.ts checks `content.write` and calls these when the
 * article's destination is a connector site. A conflict (edited or deleted in WordPress) comes
 * back as fieldErrors.conflict so the editor can offer Overwrite / Publish again.
 */

const NO_SERVICE = "The server is missing SUPABASE_SECRET_KEY, so it can't publish to the site."
const admin = () => createSupabaseAdminClient() as unknown as Db

type Visible = {
  id: string
  status: string
  title: string
  publish_at: string | null
  wp_post_id: number | null
  wp_connection_id: string | null
}

/** The article as the person sees it (RLS), so nobody acts on an article they can't see. */
async function visible(db: Db, id: string): Promise<Visible | null> {
  const { data } = await db
    .from("content_articles")
    .select("id, status, title, publish_at, wp_post_id, wp_connection_id")
    .eq("id", id)
    .eq("site_kind", "wp_connector")
    .maybeSingle()
  return (data as Visible | null) ?? null
}

async function claim(db: Db, id: string): Promise<number | null> {
  const { data } = await db.rpc("content_claim_send", { p_kind: "article", p_id: id })
  const c = data as { ok: boolean; version: number | null } | null
  return c?.ok && c.version ? c.version : null
}

function asAction(r: WpSendResult): ActionResult<{ status: string; url: string | null }> {
  if (r.ok) return { ok: true, data: { status: r.status, url: r.url } }
  return {
    ok: false,
    error: r.error,
    ...(r.conflict ? { fieldErrors: { conflict: r.conflict } } : {}),
  }
}

async function send(
  userDb: Db,
  memberId: string,
  articleId: string,
  mode: WpSendMode,
  opts: { force?: boolean; allowed: string[]; notAllowed: string },
): Promise<ActionResult<{ status: string; url: string | null }>> {
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const a = await visible(userDb, articleId)
  if (!a) return { ok: false, error: "Unknown article." }
  if (!a.title.trim()) return { ok: false, error: "Give the article a title first." }
  if (!opts.allowed.includes(a.status)) return { ok: false, error: opts.notAllowed }
  const db = admin()
  const version = await claim(db, articleId)
  if (!version)
    return { ok: false, error: "This article is being sent right now. Give it a moment." }
  return asAction(
    await runWpSend(db, articleId, { mode, version, actor: memberId, force: opts.force }),
  )
}

export function wpcPublishNow(userDb: Db, memberId: string, articleId: string, force = false) {
  return send(userDb, memberId, articleId, "now", {
    force,
    allowed: ["draft", "failed", "scheduled", "cancelled"],
    notAllowed: "This article is already on the site. Use Update on the site.",
  })
}

export function wpcUpdate(userDb: Db, memberId: string, articleId: string, force = false) {
  return send(userDb, memberId, articleId, "update", {
    force,
    allowed: ["published"],
    notAllowed: "Only published articles can be updated on the site.",
  })
}

export async function wpcUnpublish(userDb: Db, memberId: string, articleId: string, force = false) {
  if (!hasSupabaseSecretKey()) return { ok: false as const, error: NO_SERVICE }
  const a = await visible(userDb, articleId)
  if (!a) return { ok: false as const, error: "Unknown article." }
  // Scheduled but never sent: nothing is on the site yet.
  if (!a.wp_post_id) {
    if (a.status !== "scheduled")
      return { ok: false as const, error: "This article isn't on the site." }
    const db = admin()
    const version = await claim(db, articleId)
    if (!version)
      return {
        ok: false as const,
        error: "This article is being sent right now. Give it a moment.",
      }
    await db.rpc("wp_store_article_result", {
      p_article_id: articleId,
      p: { release: true, actor: memberId, status: "draft", event: "unpublished" },
    })
    return { ok: true as const, data: { status: "draft", url: null } }
  }
  return send(userDb, memberId, articleId, "unpublish", {
    force,
    allowed: ["published", "failed", "scheduled"],
    notAllowed: "This article isn't published on the site.",
  })
}

export function wpcDelete(userDb: Db, memberId: string, articleId: string) {
  return send(userDb, memberId, articleId, "delete", {
    allowed: ["published", "failed", "draft", "scheduled", "cancelled"],
    notAllowed: "This article can't be removed from the site right now.",
  })
}

/** Schedule: nothing goes to WordPress yet; the content-publish cron sends it when it's due. */
export async function wpcSchedule(
  userDb: Db,
  memberId: string,
  articleId: string,
): Promise<ActionResult<{ status: string; url: string | null }>> {
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const a = await visible(userDb, articleId)
  if (!a) return { ok: false, error: "Unknown article." }
  if (!a.title.trim()) return { ok: false, error: "Give the article a title first." }
  if (!["draft", "failed", "cancelled", "scheduled"].includes(a.status)) {
    return { ok: false, error: "This article is already on the site. Use Update on the site." }
  }
  if (!a.publish_at || Date.parse(a.publish_at) < Date.now() + 2 * 60 * 1000) {
    return { ok: false, error: "Pick a publish time at least 2 minutes from now." }
  }
  const db = admin()
  const { data: conn } = a.wp_connection_id
    ? await db
        .from("wp_connections")
        .select("status, scopes")
        .eq("id", a.wp_connection_id)
        .maybeSingle()
    : { data: null }
  if (!conn || conn.status === "removed")
    return { ok: false, error: "Pick the WordPress site for this article first." }
  if (conn.scopes.length > 0 && !conn.scopes.includes("posts.write")) {
    return {
      ok: false,
      error: "The client switched off “Publish blog articles” in the LeadMaker Connector settings.",
    }
  }
  const version = await claim(db, articleId)
  if (!version)
    return { ok: false, error: "This article is being sent right now. Give it a moment." }
  await db.rpc("wp_store_article_result", {
    p_article_id: articleId,
    p: { release: true, actor: memberId, status: "scheduled", error: "" },
  })
  return { ok: true, data: { status: "scheduled", url: null } }
}

/** Scheduled connector articles that are due, sent by the content-publish cron. */
export async function sendDueWpArticles(db: Db, budgetMs: number): Promise<number> {
  const started = Date.now()
  const { data: due } = await db
    .from("content_articles")
    .select("id")
    .eq("site_kind", "wp_connector")
    .eq("status", "scheduled")
    .lte("publish_at", new Date().toISOString())
    .order("publish_at", { ascending: true })
    .limit(10)
  let sent = 0
  for (const a of due ?? []) {
    if (Date.now() - started > budgetMs) break
    const version = await claim(db, a.id)
    if (!version) continue
    await runWpSend(db, a.id, { mode: "scheduled", version, actor: null }).catch((error) => {
      console.error("[wp-connector] scheduled send failed", error)
    })
    sent++
  }
  return sent
}
