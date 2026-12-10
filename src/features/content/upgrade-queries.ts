import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { ContentStatus, PostPlatform } from "./constants"
import type { Approval } from "./queries"
import { SNIPPET_KINDS, type IdeaKind, type SnippetKind } from "./upgrade-constants"

/**
 * Reads for the content upgrade (docs/plans/content-upgrade/): labels, the team, the monthly
 * plan, notes, saved text, history, post results and the all-clients view. RLS decides what the
 * signed-in person can see.
 */

const nameOf = (m: { full_name: string; email: string } | null) => (m ? m.full_name || m.email.split("@")[0] : null)

// ---------------------------------------------------------------------------
// Labels and owners
// ---------------------------------------------------------------------------

export type Label = { id: string; name: string; slot: number }

export async function getLabels(clientId: string): Promise<Label[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_labels")
    .select("id, name, color_slot")
    .eq("client_id", clientId)
    .is("archived_at", null)
    .order("name")
  return (data ?? []).map((l) => ({ id: l.id, name: l.name, slot: l.color_slot }))
}

export type Member = { id: string; name: string }

/** People who can own content: active admins, account managers and writers. */
export async function getContentTeam(): Promise<Member[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("team_members")
    .select("id, full_name, email")
    .eq("status", "active")
    .in("role", ["admin", "manager", "writer"])
    .order("full_name")
  return (data ?? []).map((m) => ({ id: m.id, name: nameOf(m) ?? "Someone" }))
}

// ---------------------------------------------------------------------------
// Monthly plan
// ---------------------------------------------------------------------------


export type Idea = {
  id: string
  kind: IdeaKind
  title: string
  plannedOn: string | null
  keywordId: string | null
  keyword: string | null
  assigneeId: string | null
  labelId: string | null
  note: string | null
  postId: string | null
  articleId: string | null
}

export async function getIdeas(clientId: string, month: string): Promise<Idea[]> {
  const db = await createSupabaseServerClient()
  const { data, error } = await db
    .from("content_ideas")
    .select("id, kind, title, planned_on, keyword_id, assignee_id, label_id, note, post_id, article_id, keyword:keywords(phrase)")
    .eq("client_id", clientId)
    .eq("month", month)
    .order("planned_on", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(300)
  if (error) throw new Error(`Could not load the plan: ${error.message}`)
  return (data ?? []).map((i) => ({
    id: i.id,
    kind: i.kind,
    title: i.title,
    plannedOn: i.planned_on,
    keywordId: i.keyword_id,
    keyword: (i.keyword as { phrase: string } | null)?.phrase ?? null,
    assigneeId: i.assignee_id,
    labelId: i.label_id,
    note: i.note,
    postId: i.post_id,
    articleId: i.article_id,
  }))
}

/** Ideas with a day in a date range, for the calendar (dashed chips). */
export async function getIdeasBetween(clientId: string, from: string, to: string): Promise<Idea[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_ideas")
    .select("id, kind, title, planned_on, keyword_id, assignee_id, label_id, note, post_id, article_id")
    .eq("client_id", clientId)
    .gte("planned_on", from)
    .lt("planned_on", to)
    .is("post_id", null)
    .is("article_id", null)
    .limit(300)
  return (data ?? []).map((i) => ({
    id: i.id,
    kind: i.kind,
    title: i.title,
    plannedOn: i.planned_on,
    keywordId: i.keyword_id,
    keyword: null,
    assigneeId: i.assignee_id,
    labelId: i.label_id,
    note: i.note,
    postId: i.post_id,
    articleId: i.article_id,
  }))
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export type ContentComment = {
  id: string
  body: string
  at: string
  /** A team member's name, or the client's name as they typed it. */
  author: string
  fromClient: boolean
  visibility: "internal" | "client"
  resolved: boolean
}

export async function getComments(kind: "post" | "article" | "idea", id: string): Promise<ContentComment[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_comments")
    .select("id, body, created_at, client_name, from_client, visibility, resolved_at, author:team_members!content_comments_author_id_fkey(full_name, email)")
    .eq(kind === "post" ? "post_id" : kind === "article" ? "article_id" : "idea_id", id)
    .order("created_at", { ascending: true })
    .limit(200)
  return (data ?? []).map((c) => ({
    id: c.id,
    body: c.body,
    at: c.created_at,
    author: c.from_client ? c.client_name || "The client" : (nameOf(c.author) ?? "Someone"),
    fromClient: c.from_client,
    visibility: c.visibility === "client" ? "client" : "internal",
    resolved: Boolean(c.resolved_at),
  }))
}

// ---------------------------------------------------------------------------
// Saved text
// ---------------------------------------------------------------------------


export type Snippet = { id: string; kind: SnippetKind; name: string; body: string; agencyWide: boolean }

/** This client's saved text plus the agency-wide ones. */
export async function getSnippets(clientId: string): Promise<Snippet[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_snippets")
    .select("id, client_id, kind, name, body")
    .or(`client_id.eq.${clientId},client_id.is.null`)
    .order("kind")
    .order("name")
    .limit(400)
  return (data ?? []).map((s) => ({
    id: s.id,
    kind: (SNIPPET_KINDS as readonly string[]).includes(s.kind) ? (s.kind as SnippetKind) : "caption",
    name: s.name,
    body: s.body,
    agencyWide: s.client_id === null,
  }))
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export type ContentVersion = {
  id: number
  version: number
  at: string
  by: string | null
  /** A short piece of the text, to tell versions apart. */
  preview: string
  words: number
}

export async function getVersions(kind: "post" | "article", id: string): Promise<ContentVersion[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_versions")
    .select("id, version, created_at, snapshot, actor:team_members!content_versions_actor_id_fkey(full_name, email)")
    .eq(kind === "post" ? "post_id" : "article_id", id)
    .order("version", { ascending: false })
    .limit(30)
  return (data ?? []).map((v) => {
    const s = (v.snapshot ?? {}) as Record<string, unknown>
    const text =
      kind === "post"
        ? String(s.content ?? "")
        : String(s.body_html ?? "")
            .replace(/<[^>]*>/g, " ")
            .replace(/&nbsp;/g, " ")
    const clean = text.replace(/\s+/g, " ").trim()
    return {
      id: v.id,
      version: v.version,
      at: v.created_at,
      by: nameOf(v.actor),
      preview: (kind === "article" && s.title ? `${String(s.title)} · ` : "") + clean.slice(0, 140),
      words: clean ? clean.split(" ").length : 0,
    }
  })
}

// ---------------------------------------------------------------------------
// Post results
// ---------------------------------------------------------------------------

export type TargetMetrics = {
  impressions: number | null
  reach: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  saves: number | null
  clicks: number | null
  views: number | null
  syncedAt: string
}

/** Results per account of the given posts (target id → numbers). Empty until the first sync. */
export async function getMetrics(postIds: string[]): Promise<Map<string, TargetMetrics>> {
  const out = new Map<string, TargetMetrics>()
  if (!postIds.length) return out
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_post_metrics")
    .select("target_id, impressions, reach, likes, comments, shares, saves, clicks, views, synced_at")
    .in("post_id", postIds.slice(0, 200))
  for (const m of data ?? []) {
    out.set(m.target_id, {
      impressions: m.impressions,
      reach: m.reach,
      likes: m.likes,
      comments: m.comments,
      shares: m.shares,
      saves: m.saves,
      clicks: m.clicks,
      views: m.views,
      syncedAt: m.synced_at,
    })
  }
  return out
}

/** Reach (or impressions, or views) per post, for the Posts list. */
export async function getReachByPost(postIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!postIds.length) return out
  const db = await createSupabaseServerClient()
  const { data } = await db.from("content_post_metrics").select("post_id, impressions, reach, views").in("post_id", postIds.slice(0, 200))
  for (const m of data ?? []) {
    const n = m.reach ?? m.impressions ?? m.views
    if (n !== null && n !== undefined) out.set(m.post_id, (out.get(m.post_id) ?? 0) + Number(n))
  }
  return out
}

// ---------------------------------------------------------------------------
// All clients on one page
// ---------------------------------------------------------------------------

export type OverviewRow = {
  id: string
  name: string
  slug: string
  articlesTarget: number
  articlesDone: number
  gbpTarget: number
  gbpDone: number
  scheduled: number
  drafts: number
  waiting: number
  attention: number
  ideas: number
  nextAt: string | null
}

export async function getContentOverview(month: string): Promise<OverviewRow[]> {
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("content_overview", { p_month: month })
  if (error) throw new Error(`Could not load the content overview: ${error.message}`)
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0)
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    slug: String(r.slug ?? ""),
    articlesTarget: n(r.articles_target),
    articlesDone: n(r.articles_done),
    gbpTarget: n(r.gbp_target),
    gbpDone: n(r.gbp_done),
    scheduled: n(r.scheduled),
    drafts: n(r.drafts),
    waiting: n(r.waiting),
    attention: n(r.attention),
    ideas: n(r.ideas),
    nextAt: typeof r.next_at === "string" ? r.next_at : null,
  }))
}

/** What the signed-in person owns and hasn't published yet, across clients. */
export type MyItem = {
  kind: "post" | "article"
  id: string
  title: string
  status: ContentStatus
  approval: Approval
  when: string | null
  client: { name: string; slug: string }
  platforms: PostPlatform[]
}

export async function getMyContent(memberId: string): Promise<MyItem[]> {
  const db = await createSupabaseServerClient()
  const [posts, articles] = await Promise.all([
    db
      .from("content_posts")
      .select("id, title, content, status, approval, scheduled_for, client:clients!inner(name, slug, delete_after), targets:content_post_targets(platform)")
      .eq("assignee_id", memberId)
      .in("status", ["draft", "scheduled", "failed", "partial"])
      .order("scheduled_for", { ascending: true, nullsFirst: false })
      .limit(100),
    db
      .from("content_articles")
      .select("id, title, status, approval, publish_at, client:clients!inner(name, slug, delete_after)")
      .eq("assignee_id", memberId)
      .in("status", ["draft", "scheduled", "failed"])
      .order("publish_at", { ascending: true, nullsFirst: false })
      .limit(100),
  ])
  type C = { name: string; slug: string; delete_after: string | null }
  const out: MyItem[] = []
  for (const p of posts.data ?? []) {
    const c = p.client as unknown as C
    if (c.delete_after) continue
    out.push({
      kind: "post",
      id: p.id,
      title: p.title || p.content.replace(/\s+/g, " ").trim().slice(0, 90) || "Untitled post",
      status: p.status,
      approval: p.approval,
      when: p.scheduled_for,
      client: { name: c.name, slug: c.slug },
      platforms: ((p.targets ?? []) as { platform: PostPlatform }[]).map((t) => t.platform),
    })
  }
  for (const a of articles.data ?? []) {
    const c = a.client as unknown as C
    if (c.delete_after) continue
    out.push({
      kind: "article",
      id: a.id,
      title: a.title || "Untitled article",
      status: a.status,
      approval: a.approval,
      when: a.publish_at,
      client: { name: c.name, slug: c.slug },
      platforms: [],
    })
  }
  return out.sort((x, y) => (x.when ?? "9999").localeCompare(y.when ?? "9999"))
}
