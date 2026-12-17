import "server-only"

import type { Db } from "@/lib/dataforseo/client"
import { checkGitArticles, type SiteCheck } from "./git"
import { checkConnectorArticles, checkZernioArticles } from "./wordpress"

/** Checks one article's site now, whatever it was published through. Server only, admin client. */
export async function checkArticleSite(db: Db, articleId: string): Promise<SiteCheck> {
  const { data: a } = await db
    .from("content_articles")
    .select("client_id, site_kind, status, removed_at, git_connection_id, wp_connection_id")
    .eq("id", articleId)
    .maybeSingle()
  if (!a || (a.status !== "published" && !a.removed_at)) return { ok: true, changed: 0, problem: null }
  if (a.site_kind === "git") {
    return a.git_connection_id
      ? checkGitArticles(db, a.git_connection_id, { pageOf: articleId, force: true })
      : { ok: false, changed: 0, problem: "The Git site was disconnected." }
  }
  if (a.site_kind === "wp_connector") {
    return a.wp_connection_id
      ? checkConnectorArticles(db, a.wp_connection_id)
      : { ok: false, changed: 0, problem: "The WordPress site was disconnected." }
  }
  return checkZernioArticles(db, a.client_id, { articleId })
}
