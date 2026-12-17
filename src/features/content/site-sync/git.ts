import "server-only"

import { pageIsLive } from "@/features/git-sites/deploy"
import { readFieldMap } from "@/features/git-sites/field-map"
import { liveUrl } from "@/features/git-sites/files"
import { parseFrontMatter } from "@/features/git-sites/frontmatter"
import { clientFor } from "@/features/git-sites/server"
import type { Db } from "@/lib/dataforseo/client"
import { gitHubProblem, type GitHub } from "@/lib/github/app"
import type { Json } from "@/lib/supabase/database.types"
import { askFirst, decideGit, isHidden, readStory, sameIds, type GitKnown } from "./decide"

/**
 * Git sites: are our published articles still in the repo? (docs/plans/site-sync/00-plan.md.)
 * One tiny request tells whether the branch moved; only then the post folders are listed and
 * every article is compared at once. The repo is the truth: an error changes nothing.
 */

export type SiteCheck = { ok: boolean; changed: number; problem: string | null }

const COLUMNS =
  "id, client_id, title, status, live_url, published_at, git_path, git_blob_sha, git_committed_at, sending_at, site_seen, site_state, removed_at, removed_how, removed_from"
type Row = {
  id: string
  client_id: string
  title: string
  status: string
  live_url: string | null
  published_at: string | null
  git_path: string | null
  git_blob_sha: string | null
  git_committed_at: string | null
  sending_at: string | null
  site_seen: string | null
  site_state: string
  removed_at: string | null
  removed_how: string | null
  removed_from: Json | null
}
type Conn = {
  id: string
  auth_method: "github_app" | "token"
  installation_id: number | null
  repo_id: number | null
  owner: string
  repo: string
  branch: string
  status: string
  folder: string | null
  field_map: Json | null
  url_pattern: string | null
  site_url: string | null
  seen_head: string | null
  pending_removals: string[]
}

const MIN = 60_000
const within = (iso: string | null, ms: number) => Boolean(iso && Date.now() - Date.parse(iso) < ms)
const dirOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/")))
/** Commits looked up for missing files in one check; more than that is "many at once" anyway. */
const MAX_STORIES = 30

/** Applies one result through the single database function. Returns true when the article changed. */
export async function applySiteResult(db: Db, articleId: string, p: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.rpc("content_article_site_result", { p_article_id: articleId, p: p as Json })
  if (error) throw new Error(`Saving a site check failed: ${error.message}`)
  return ["gone", "hidden", "back", "moved", "changed", "not_showing"].includes(String(data))
}

/** Who removed or renamed a file, when, and in which commit. */
async function storyOf(gh: GitHub, c: Conn, head: string, path: string) {
  const commit = await gh.lastCommitFor(c.owner, c.repo, head, path)
  // No commit on this branch ever had the file: another branch was chosen, or history was rewritten.
  if (!commit) return { known: false, verdict: { kind: "unclear" as const }, facts: {} }
  return {
    known: true,
    verdict: readStory(path, { file: commit.file }),
    facts: { by: commit.author, at: commit.date, ref: `https://github.com/${c.owner}/${c.repo}/commit/${commit.sha}` },
  }
}

/** The address and slug of a post file that has a new name. */
async function addressOf(gh: GitHub, c: Conn, head: string, a: Row, path: string) {
  const file = await gh.getFile(c.owner, c.repo, path, head)
  const data = file ? (parseFrontMatter(file.content.toString("utf8").slice(0, 100_000))?.data ?? {}) : {}
  const map = readFieldMap(c.field_map)
  const own = map.slug ? data[map.slug] : null
  const slug = typeof own === "string" && own.trim() ? own.trim() : path.split("/").pop()!.replace(/\.[^.]+$/, "").replace(/^\d{4}-\d{2}-\d{2}-/, "")
  const from = (a.removed_from ?? {}) as { url?: string; published_at?: string }
  const date = new Date(a.published_at ?? from.published_at ?? Date.now())
  const next = liveUrl(c.site_url, c.url_pattern, { slug, date })
  const old = a.live_url ?? from.url ?? null
  // The file's new name doesn't always change the address (some sites keep it in the front matter).
  if (next && old && next !== old && !(await pageIsLive(next, a.title)).live && (await pageIsLive(old, a.title)).live) {
    return { slug: null, url: old, sha: file?.sha ?? null }
  }
  return { slug, url: next, sha: file?.sha ?? null }
}

export async function checkGitArticles(
  db: Db,
  connectionId: string,
  opts: {
    /** Look at the folder even when the branch hasn't moved. */
    force?: boolean
    /** A person said "yes, remove them". */
    confirmed?: boolean
    /** Also look whether this article's page really shows. */
    pageOf?: string
  } = {},
): Promise<SiteCheck> {
  const none: SiteCheck = { ok: true, changed: 0, problem: null }
  const { data: conn } = await db
    .from("git_connections")
    .select("id, auth_method, installation_id, repo_id, owner, repo, branch, status, folder, field_map, url_pattern, site_url, seen_head, pending_removals")
    .eq("id", connectionId)
    .maybeSingle()
  const c = conn as Conn | null
  if (!c || c.status === "removed") return { ok: false, changed: 0, problem: "The Git site was disconnected." }

  const { data: found } = await db
    .from("content_articles")
    .select(COLUMNS)
    .eq("git_connection_id", c.id)
    .or("status.eq.published,removed_at.not.is.null")
    .limit(1000)
  const pathOf = (a: Row) => a.git_path ?? ((a.removed_from as { git_path?: string } | null)?.git_path ?? null)
  const blobOf = (a: Row) => a.git_blob_sha ?? ((a.removed_from as { git_blob_sha?: string } | null)?.git_blob_sha ?? null)
  const rows = ((found ?? []) as unknown as Row[]).filter((a) => pathOf(a))
  const stamp = (p: { seen_head?: string | null } = {}) => db.from("git_connections").update({ posts_checked_at: new Date().toISOString(), ...p }).eq("id", c.id)
  if (!rows.length) {
    await stamp()
    return none
  }

  try {
    const gh = await clientFor(db, c)
    // Proves we can still see the repo and the branch: GitHub answers "not found" for both a
    // deleted file and a repo we lost access to.
    const head = await gh.getRef(c.owner, c.repo, c.branch)
    if (head === c.seen_head && !opts.force && !opts.confirmed) {
      await stamp()
      return none
    }

    const files = new Map<string, string>()
    let full = true
    const folders = new Set([...(c.folder !== null ? [c.folder] : []), ...rows.map((a) => dirOf(pathOf(a)!))])
    for (const folder of [...folders].slice(0, 10)) {
      const list = await gh.listFolder(c.owner, c.repo, folder, head)
      if (!list) continue // Git has no empty folders: the last post takes its folder with it.
      if (list.length >= 1000) full = false
      for (const e of list) if (e.type === "file") files.set(e.path, e.sha)
    }

    const byId = new Map(rows.map((a) => [a.id, a]))
    const known = rows.map((a): GitKnown => ({
      id: a.id,
      path: pathOf(a)!,
      blob: blobOf(a),
      seen: a.site_seen,
      state: a.removed_how === "deleted" ? "deleted" : a.removed_how === "unpublished" ? "hidden" : "published",
      busy: within(a.sending_at, 3 * MIN) || within(a.git_committed_at, 2 * MIN),
    }))
    const verdicts = decideGit(known, files)
    const draft = readFieldMap(c.field_map).draft
    let changed = 0
    let unsettled = verdicts.some((v) => v.kind === "busy")
    const apply = async (id: string, p: Record<string, unknown>) => {
      if (await applySiteResult(db, id, p)) changed++
    }

    const missing: { id: string; path: string }[] = []
    for (const v of verdicts) {
      const a = byId.get(v.id)!
      if (v.kind === "missing") missing.push({ id: v.id, path: v.path })
      else if (v.kind === "look") {
        const file = await gh.getFile(c.owner, c.repo, v.path, head)
        if (!file) {
          unsettled = true
          continue
        }
        const hidden = isHidden(parseFrontMatter(file.content.toString("utf8").slice(0, 100_000))?.data ?? {}, draft)
        if (hidden && a.removed_how === "unpublished") await apply(a.id, { kind: "hidden", seen: v.blob })
        else if (hidden) await apply(a.id, { kind: "hidden", seen: v.blob, ...(await storyOf(gh, c, head, v.path)).facts })
        else if (a.removed_how) await apply(a.id, { kind: "back", path: v.path, blob: v.blob })
        // Back to exactly what we sent: not edited any more.
        else await apply(a.id, v.blob === a.git_blob_sha ? { kind: "same", seen: v.blob } : { kind: "changed", seen: v.blob })
      } else if (v.kind === "moved") {
        const to = await addressOf(gh, c, head, a, v.path)
        await apply(a.id, { kind: "moved", path: v.path, blob: v.blob, url: to.url, slug: to.slug })
      } else if (v.kind === "back") {
        const to = v.path === pathOf(a) ? null : await addressOf(gh, c, head, a, v.path)
        await apply(a.id, { kind: "back", path: v.path, blob: v.blob, ...(to?.url ? { url: to.url } : {}) })
      }
    }

    // What happened to each missing file: deleted, or renamed and edited. Everything is read at
    // the same commit (head), so a push in between can't mix two states.
    const gone: { id: string; facts: Record<string, unknown> }[] = []
    const notShowing = async (id: string) => {
      const a = byId.get(id)!
      if (!a.removed_at && a.site_state !== "not_showing") await apply(id, { kind: "not_showing" })
    }
    for (const [i, m] of missing.entries()) {
      if (i >= MAX_STORIES) {
        gone.push({ id: m.id, facts: {} })
        continue
      }
      if (!full && (await gh.getFile(c.owner, c.repo, m.path, head))) continue
      const story = await storyOf(gh, c, head, m.path)
      if (!story.known && !opts.confirmed) {
        await notShowing(m.id)
        continue
      }
      if (story.verdict.kind === "moved") {
        const a = byId.get(m.id)!
        const to = await addressOf(gh, c, head, a, story.verdict.path)
        if (to.sha) {
          await apply(m.id, { kind: "moved", path: story.verdict.path, blob: to.sha, url: to.url, slug: to.slug })
          continue
        }
      }
      gone.push({ id: m.id, facts: story.facts })
    }

    const live = (id: string) => !byId.get(id)!.removed_at
    const next = askFirst({
      gone: gone.map((g) => g.id).filter(live),
      read: rows.map((a) => a.id),
      published: rows.filter((a) => !a.removed_at).length,
      pending: c.pending_removals,
      confirmed: Boolean(opts.confirmed),
    })
    for (const g of gone) if (!next.ask.includes(g.id)) await apply(g.id, { kind: "gone", ...g.facts })
    if (!sameIds(next.pending, c.pending_removals)) {
      await db.rpc("content_removals_pending", { p_kind: "git", p_connection_id: c.id, p_articles: next.pending })
    }

    // The file is there but the page isn't: a broken build, or the site leaves it out.
    const one = opts.pageOf ? byId.get(opts.pageOf) : undefined
    if (one?.live_url && !one.removed_at && verdicts.find((v) => v.id === one.id)?.kind === "same") {
      const page = await pageIsLive(one.live_url, one.title)
      if (page.status === 404 || page.status === 410) await notShowing(one.id)
      else if (page.live && one.site_state === "not_showing") await apply(one.id, { kind: "same" })
    }

    await stamp(unsettled ? {} : { seen_head: head })
    return { ok: true, changed, problem: null }
  } catch (e) {
    // GitHub is down, busy or refuses us: nothing is removed, the next check tries again. The
    // daily health check is what marks a connection as broken.
    console.error("[site-sync] git check failed", connectionId, e)
    return { ok: false, changed: 0, problem: gitHubProblem(e) }
  }
}

/** The 5-minute job: every connected Git site that has articles, longest waiting first. */
export async function checkGitSites(db: Db, left: () => number): Promise<{ sites: number; changed: number }> {
  const out = { sites: 0, changed: 0 }
  const { data } = await db
    .from("git_connections")
    .select("id, client:clients!inner(delete_after)")
    .eq("status", "connected")
    .is("client.delete_after", null)
    .order("posts_checked_at", { ascending: true, nullsFirst: true })
    .limit(200)
  const queue = [...(data ?? [])]
  const worker = async () => {
    while (queue.length && left() > 0) {
      const r = await checkGitArticles(db, queue.shift()!.id)
      out.sites++
      out.changed += r.changed
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  return out
}
