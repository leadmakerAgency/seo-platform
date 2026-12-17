import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import { linksTo } from "./decide"

/** Reads for "Removed from the site" (docs/plans/site-sync/00-plan.md). Everything goes through RLS. */

export type PendingRemoval = { kind: "git" | "wp_connector" | "wordpress"; id: string; site: string; articles: { id: string; title: string }[] }

const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "")

/** Sites where many articles vanished at once: a person says whether that's right. */
export async function getPendingRemovals(clientId: string): Promise<PendingRemoval[]> {
  const db = await createSupabaseServerClient()
  const [git, wp, settings] = await Promise.all([
    db.from("git_connections").select("id, owner, repo, site_url, pending_removals").eq("client_id", clientId).eq("status", "connected").not("pending_removals", "eq", "{}"),
    db.from("wp_connections").select("id, home_url, pending_removals").eq("client_id", clientId).eq("status", "connected").not("pending_removals", "eq", "{}"),
    db.from("content_settings").select("wp_site_url, pending_removals").eq("client_id", clientId).not("pending_removals", "eq", "{}").maybeSingle(),
  ])
  const found = [
    ...(git.data ?? []).map((c) => ({ kind: "git" as const, id: c.id, site: c.site_url ? host(c.site_url) : `${c.owner}/${c.repo}`, ids: c.pending_removals })),
    ...(wp.data ?? []).map((c) => ({ kind: "wp_connector" as const, id: c.id, site: host(c.home_url), ids: c.pending_removals })),
    ...(settings.data ? [{ kind: "wordpress" as const, id: clientId, site: settings.data.wp_site_url ? host(settings.data.wp_site_url) : "WordPress", ids: settings.data.pending_removals }] : []),
  ]
  if (!found.length) return []
  const { data: articles } = await db.from("content_articles").select("id, title").eq("status", "published").in("id", found.flatMap((f) => f.ids).slice(0, 200))
  const titles = new Map((articles ?? []).map((a) => [a.id, a.title || "Untitled article"]))
  return found
    .map(({ ids, ...f }) => ({ ...f, articles: ids.filter((id) => titles.has(id)).map((id) => ({ id, title: titles.get(id)! })) }))
    .filter((f) => f.articles.length > 0)
}

/** Addresses of articles that are gone from the site, so a post linking to one can say so. */
export async function getRemovedLinks(clientId: string): Promise<string[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db.from("content_articles").select("removed_from").eq("client_id", clientId).not("removed_at", "is", null).limit(200)
  return (data ?? []).map((a) => (a.removed_from as { url?: string } | null)?.url).filter((u): u is string => Boolean(u))
}

/** Posts still to go out that link to this address. */
export async function getPostsLinkingTo(clientId: string, url: string): Promise<{ id: string; title: string; scheduled: boolean }[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_posts")
    .select("id, title, content, status, targets:content_post_targets(custom_content, settings)")
    .eq("client_id", clientId)
    .in("status", ["draft", "scheduled"])
    .limit(500)
  return (data ?? [])
    .filter((p) => linksTo([p.content, ...p.targets.flatMap((t) => [t.custom_content ?? "", JSON.stringify(t.settings ?? "")])].join("\n"), url))
    .map((p) => ({ id: p.id, title: p.title || p.content.replace(/\s+/g, " ").trim().slice(0, 60) || "Untitled post", scheduled: p.status === "scheduled" }))
}
