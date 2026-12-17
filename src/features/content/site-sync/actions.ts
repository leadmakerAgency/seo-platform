"use server"

import { refresh } from "next/cache"

import type { ActionResult } from "@/features/tasks/schemas"
import { getCurrentMember, PermissionError, requirePermission } from "@/lib/auth"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { checkArticleSite } from "./check"
import { checkGitArticles, type SiteCheck } from "./git"
import type { PendingRemoval } from "./queries"
import { checkConnectorArticles, checkZernioArticles } from "./wordpress"

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)
const admin = () => createSupabaseAdminClient() as unknown as Db
const NO_SERVICE = "The server is missing SUPABASE_SECRET_KEY, so it can't check the site."

async function guard(): Promise<string | null> {
  try {
    await requirePermission("content.write")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

/**
 * Is this article still on the client's site? Runs when someone opens it ("quiet") and from
 * Check the site. Reading only, so everyone who can see the article may ask.
 */
export async function checkArticleNow(articleId: string): Promise<ActionResult<{ changed: boolean }>> {
  await getCurrentMember()
  if (!isUuid(articleId)) return { ok: false, error: "Unknown article." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const db = await createSupabaseServerClient()
  const { data: a } = await db.from("content_articles").select("id").eq("id", articleId).maybeSingle()
  if (!a) return { ok: false, error: "Unknown article." }
  const r = await checkArticleSite(admin(), articleId)
  return r.ok ? { ok: true, data: { changed: r.changed > 0 } } : { ok: false, error: r.problem ?? "The site didn't answer. Try again in a moment." }
}

/** The Articles tab: the client's sites that weren't checked in the last minutes. */
export async function checkClientSites(clientId: string): Promise<{ changed: boolean }> {
  await getCurrentMember()
  if (!isUuid(clientId) || !hasSupabaseSecretKey()) return { changed: false }
  const db = await createSupabaseServerClient()
  const before = (ms: number) => `posts_checked_at.is.null,posts_checked_at.lt.${new Date(Date.now() - ms).toISOString()}`
  const [{ data: git }, { data: wp }] = await Promise.all([
    db.from("git_connections").select("id").eq("client_id", clientId).eq("status", "connected").or(before(60_000)).limit(5),
    db.from("wp_connections").select("id").eq("client_id", clientId).eq("status", "connected").or(before(5 * 60_000)).limit(5),
  ])
  let changed = 0
  for (const c of git ?? []) changed += (await checkGitArticles(admin(), c.id)).changed
  for (const c of wp ?? []) changed += (await checkConnectorArticles(admin(), c.id)).changed
  return { changed: changed > 0 }
}

/** "Keep as a draft": out of Removed, and not deleted after 30 days. */
export async function keepRemovedArticle(articleId: string): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(articleId)) return { ok: false, error: "Unknown article." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("content_article_keep", { p_id: articleId })
  if (error) return { ok: false, error: error.code === "P0001" || error.code === "42501" ? error.message : "Couldn't keep it. Try again." }
  refresh()
  return { ok: true }
}

/** "12 articles seem to be gone. Is that right?": yes removes them, no looks again. */
export async function answerRemovals(kind: PendingRemoval["kind"], id: string, remove: boolean): Promise<ActionResult<{ changed: number }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id)) return { ok: false, error: "Unknown site." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  // The person must be able to see the site (RLS).
  const db = await createSupabaseServerClient()
  const { data: seen } =
    kind === "git"
      ? await db.from("git_connections").select("id").eq("id", id).maybeSingle()
      : kind === "wp_connector"
        ? await db.from("wp_connections").select("id").eq("id", id).maybeSingle()
        : await db.from("clients").select("id").eq("id", id).maybeSingle()
  if (!seen) return { ok: false, error: "Unknown site." }
  const r: SiteCheck =
    kind === "git"
      ? await checkGitArticles(admin(), id, { force: true, confirmed: remove })
      : kind === "wp_connector"
        ? await checkConnectorArticles(admin(), id, { confirmed: remove })
        : await checkZernioArticles(admin(), id, { confirmed: remove })
  if (!r.ok) return { ok: false, error: r.problem ?? "The site didn't answer. Try again in a moment." }
  refresh()
  return { ok: true, data: { changed: r.changed } }
}
