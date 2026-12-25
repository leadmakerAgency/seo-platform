import "server-only"

import { ROLE_GROUP, type KeywordRole } from "@/lib/keyword-role/types"
import { isSocialPlatform, type SocialAccountStatus, type SocialPlatform } from "@/features/connections/constants"
import { agencyMonth } from "@/lib/dates"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { excerptIsMeta, readFieldMap } from "@/features/git-sites/field-map"
import { RECHECK_OPEN_MS } from "./in-flight"
import { PAGE_SIZE } from "./list"
import { BLOCKED_PLATFORMS, type ContentStatus, type MediaKind, type PostPlatform, type TargetSettings, type TargetStatus } from "./constants"

/** Everything the Content page reads (RLS: the team on clients they can see). */

const nameOf = (m: { full_name: string; email: string } | null) => (m ? m.full_name || m.email.split("@")[0] : null)

export type ContentSettings = {
  timezone: string
  defaultCtaUrl: string | null
  signature: string | null
  wpAccountId: string | null
  wpBlogId: string | null
  wpBlogName: string | null
  wpSiteUrl: string | null
  wpDefaultAuthor: string | null
  wpDefaultTags: string[]
  /** Where new articles go by default. */
  siteKind: SiteKind
  gitConnectionId: string | null
  gitDefaultAuthor: string | null
  gitDefaultTags: string[]
  /** The LeadMaker Connector site articles go to by default, and its default categories. */
  wpConnectorConnectionId: string | null
  wpDefaultCategories: number[]
  /** Client approval, per kind: off, optional (ask when you want) or required (nothing goes out without it). */
  approvalPosts: ApprovalMode
  approvalArticles: ApprovalMode
  /** What happens to a post the client never answered: hold it, or publish anyway. */
  approvalOverdue: "hold" | "publish"
  /** How the client sounds, for AI drafts. */
  voice: string | null
  voiceAvoid: string | null
  /** Add tracking tags to links to the client's own site. */
  utmEnabled: boolean
  utmCampaign: string | null
  /** Suggested posting times from past results: [{ day: 0-6 (Sunday first), hour: 0-23, score }] in the client's time zone. */
  bestTimes: BestTime[]
}

export type ApprovalMode = "off" | "optional" | "required"
export type Approval = "none" | "pending" | "approved" | "changes_requested"
export type BestTime = { day: number; hour: number; score: number }

const modeOf = (v: unknown): ApprovalMode => (v === "optional" || v === "required" ? v : "off")
const bestTimesOf = (v: unknown): BestTime[] =>
  Array.isArray(v)
    ? v
        .map((x) => x as Record<string, unknown>)
        .filter((x) => Number.isInteger(x.day) && Number.isInteger(x.hour))
        .map((x) => ({ day: x.day as number, hour: x.hour as number, score: Number(x.score ?? 0) }))
        .slice(0, 12)
    : []

/** Where an article goes: WordPress through Zernio, a Git site, or the LeadMaker Connector. */
export type SiteKind = "wordpress" | "git" | "wp_connector"

const siteKindOf = (v: string | null | undefined): SiteKind =>
  v === "git" ? "git" : v === "wp_connector" ? "wp_connector" : "wordpress"

/** A WordPress site connected with the LeadMaker Connector, as the Content page needs it. */
export type ConnectorSiteLite = {
  id: string
  /** "acmepools.com" */
  label: string
  homeUrl: string
  status: "connected" | "needs_attention"
  /** The client left "Publish blog articles" on. */
  canPublish: boolean
  /** The SEO plugin's name ("Yoast SEO"), or null without one. */
  seoName: string | null
}

/** A connected Git site (Sveltia / Decap), as the Content page needs it. */
export type GitSiteLite = {
  id: string
  repo: string
  /** "southafricasdr.com", or the repo when there's no site address yet. */
  label: string
  siteUrl: string | null
  urlPattern: string | null
  status: "connected" | "needs_attention"
  /** Setup is complete and the connection works. */
  ready: boolean
  hasAuthorField: boolean
  hasSeoTitleField: boolean
  /** The site uses the excerpt as its meta description. */
  excerptIsMeta: boolean
}

export type ContentAccount = {
  id: string
  zernioAccountId: string
  platform: SocialPlatform
  status: SocialAccountStatus
  name: string
  username: string | null
  avatarUrl: string | null
  profileUrl: string | null
  canPost: boolean | null
}

export type ContentBase = {
  settings: ContentSettings
  accounts: ContentAccount[]
  wordpress: ContentAccount[]
  gitSites: GitSiteLite[]
  connectorSites: ConnectorSiteLite[]
  progress: {
    month: string
    articles: number
    articlesTarget: number
    gbpPosts: number
    gbpTarget: number
    scheduledPosts: number
    scheduledArticles: number
    /** Failed or partly published posts, and failed articles. */
    failedPosts: number
    failedArticles: number
    /** Scheduled posts with an account that needs reconnecting: they will fail unless fixed. */
    brokenScheduled: number
    /** Published WordPress articles whose SEO fields still have to be pasted. */
    seoToPaste: number
    /** Everything that needs a person: failures, scheduled posts about to fail, changes the client asked for. */
    failed: number
    /** Waiting for the client's approval / the client asked for changes / waiting past its time. */
    waiting: number
    changes: number
    overdue: number
    /** Ideas on this month's plan that nobody has started writing, by kind. */
    ideas: { article: number; gbp_post: number; social_post: number }
  }
  /** How many posts and articles each list filter holds. */
  counts: { posts: FilterCounts; articles: FilterCounts }
  /** The client's website host ("acmepools.com"), for tracking tags on links. */
  clientSite: string | null
}

export type FilterCounts = { all: number; draft: number; scheduled: number; published: number; failed: number; removed: number }

const countsOf = (v: unknown): FilterCounts => {
  const o = (v ?? {}) as Record<string, unknown>
  const n = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : 0)
  return { all: n("all"), draft: n("draft"), scheduled: n("scheduled"), published: n("published"), failed: n("failed"), removed: n("removed") }
}

export async function getContentBase(clientId: string): Promise<ContentBase> {
  const db = await createSupabaseServerClient()
  const month = agencyMonth()
  const [settings, accounts, summary, git, wpc, site] =
    await Promise.all([
      db.from("content_settings").select("*").eq("client_id", clientId).maybeSingle(),
      db
        .from("social_accounts")
        .select("id, zernio_account_id, platform, status, display_name, username, location_name, avatar_url, profile_url, can_post")
        .eq("client_id", clientId)
        .neq("status", "removed")
        .order("connected_at", { ascending: true }),
      // Counts, the month's progress and what needs attention, in one call (migration 0102).
      db.rpc("content_summary", { p_client_id: clientId, p_month: month }),
      db
        .from("git_connections")
        .select("id, owner, repo, status, folder, url_pattern, site_url, field_map")
        .eq("client_id", clientId)
        .neq("status", "removed")
        .order("created_at", { ascending: true }),
      db
        .from("wp_connections")
        .select("id, home_url, status, scopes, seo_plugin, detected")
        .eq("client_id", clientId)
        .neq("status", "removed")
        .order("created_at", { ascending: true }),
      db.from("clients").select("website").eq("id", clientId).maybeSingle(),
    ])
  if (accounts.error) throw new Error(`Could not load the client's accounts: ${accounts.error.message}`)

  const s = settings.data
  const all = (accounts.data ?? []).map<ContentAccount>((a) => ({
    id: a.id,
    zernioAccountId: a.zernio_account_id,
    platform: a.platform,
    status: a.status,
    name: a.location_name || a.display_name || a.username || "Unnamed account",
    username: a.username,
    avatarUrl: a.avatar_url,
    profileUrl: a.profile_url,
    canPost: a.can_post,
  }))
  if (summary.error) throw new Error(`Could not load the content summary: ${summary.error.message}`)
  const sm = (summary.data ?? {}) as Record<string, unknown>
  const num = (k: string) => (typeof sm[k] === "number" ? (sm[k] as number) : 0)
  const postCounts = countsOf(sm.posts)
  const articleCounts = countsOf(sm.articles)
  const seoToPaste = Number(((sm.articles ?? {}) as Record<string, unknown>).seo_to_paste ?? 0)
  const both = (k: string) =>
    Number(((sm.posts ?? {}) as Record<string, unknown>)[k] ?? 0) + Number(((sm.articles ?? {}) as Record<string, unknown>)[k] ?? 0)
  const ideas = (sm.ideas ?? {}) as Record<string, unknown>
  return {
    settings: {
      timezone: s?.timezone ?? "America/Phoenix",
      defaultCtaUrl: s?.default_cta_url ?? null,
      signature: s?.signature ?? null,
      wpAccountId: s?.wp_account_id ?? null,
      wpBlogId: s?.wp_blog_id ?? null,
      wpBlogName: s?.wp_blog_name ?? null,
      wpSiteUrl: s?.wp_site_url ?? null,
      wpDefaultAuthor: s?.wp_default_author ?? null,
      wpDefaultTags: s?.wp_default_tags ?? [],
      siteKind: siteKindOf(s?.site_kind),
      gitConnectionId: s?.git_connection_id ?? null,
      gitDefaultAuthor: s?.git_default_author ?? null,
      gitDefaultTags: s?.git_default_tags ?? [],
      wpConnectorConnectionId: s?.wp_connector_connection_id ?? null,
      wpDefaultCategories: s?.wp_default_categories ?? [],
      approvalPosts: modeOf(s?.approval_posts),
      approvalArticles: modeOf(s?.approval_articles),
      approvalOverdue: s?.approval_overdue === "publish" ? "publish" : "hold",
      voice: s?.voice ?? null,
      voiceAvoid: s?.voice_avoid ?? null,
      utmEnabled: Boolean(s?.utm_enabled),
      utmCampaign: s?.utm_campaign ?? null,
      bestTimes: bestTimesOf(s?.best_times),
    },
    // X is left out: Zernio charges per post there, and Content adds no extra cost.
    accounts: all.filter((a) => isSocialPlatform(a.platform) && !BLOCKED_PLATFORMS.has(a.platform)),
    wordpress: all.filter((a) => a.platform === "wordpress"),
    gitSites: (git.data ?? []).map((g) => {
      const map = readFieldMap(g.field_map)
      return {
        id: g.id,
        repo: `${g.owner}/${g.repo}`,
        label: g.site_url ? g.site_url.replace(/^https?:\/\//, "") : `${g.owner}/${g.repo}`,
        siteUrl: g.site_url,
        urlPattern: g.url_pattern,
        status: g.status === "connected" ? "connected" : "needs_attention",
        ready: g.status === "connected" && Boolean(g.folder && g.url_pattern && g.site_url),
        hasAuthorField: Boolean(map.author),
        hasSeoTitleField: Boolean(map.seoTitle),
        excerptIsMeta: excerptIsMeta(map),
      }
    }),
    connectorSites: (wpc.data ?? []).map((w) => {
      const site = ((w.detected ?? {}) as { site?: { name?: string | null; seo_plugin?: { name?: string | null } } }).site
      return {
        id: w.id,
        label: w.home_url.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, ""),
        homeUrl: w.home_url,
        status: w.status === "connected" ? ("connected" as const) : ("needs_attention" as const),
        canPublish: w.scopes.length === 0 || w.scopes.includes("posts.write"),
        seoName: w.seo_plugin !== "none" && w.seo_plugin !== "other" ? (site?.seo_plugin?.name ?? null) : null,
      }
    }),
    progress: {
      month,
      articles: num("articles_done"),
      articlesTarget: num("articles_target"),
      gbpPosts: num("gbp_done"),
      gbpTarget: num("gbp_target"),
      scheduledPosts: postCounts.scheduled,
      scheduledArticles: articleCounts.scheduled,
      failedPosts: postCounts.failed,
      failedArticles: articleCounts.failed,
      brokenScheduled: num("broken_scheduled"),
      seoToPaste,
      failed: postCounts.failed + articleCounts.failed + num("broken_scheduled") + both("changes"),
      waiting: both("waiting"),
      changes: both("changes"),
      overdue: both("overdue"),
      ideas: { article: Number(ideas.article ?? 0), gbp_post: Number(ideas.gbp_post ?? 0), social_post: Number(ideas.social_post ?? 0) },
    },
    counts: { posts: postCounts, articles: articleCounts },
    clientSite: site.data?.website ? site.data.website.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, "") || null : null,
  }
}

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

export type PostTarget = {
  id: string
  socialAccountId: string | null
  zernioAccountId: string
  platform: PostPlatform
  accountName: string | null
  customContent: string | null
  customMediaIds: string[] | null
  settings: TargetSettings
  status: TargetStatus
  url: string | null
  error: string | null
  errorCategory: string | null
}

export type PostRow = {
  id: string
  title: string | null
  content: string
  mediaIds: string[]
  status: ContentStatus
  scheduledFor: string | null
  timezone: string | null
  zernioPostId: string | null
  version: number
  sentVersion: number | null
  sending: boolean
  /** When Zernio was last asked about it. */
  lastSyncedAt: string | null
  lastError: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  createdBy: string | null
  targets: PostTarget[]
  labelId: string | null
  assigneeId: string | null
  /** Posts made by "Repeat" share one. */
  seriesId: string | null
  approval: Approval
  approvalDecidedAt: string | null
  approvalBy: string | null
  approvalNote: string | null
}

const POST_SELECT = `id, title, content, media_ids, status, scheduled_for, timezone, zernio_post_id, version, sent_version,
  label_id, assignee_id, series_id, approval, approval_decided_at, approval_by_name, approval_note,
  sending_at, last_synced_at, last_error, published_at, created_at, updated_at,
  creator:team_members!content_posts_created_by_fkey(full_name, email),
  targets:content_post_targets(id, social_account_id, zernio_account_id, platform, account_name, custom_content,
    custom_media_ids, settings, status, platform_post_url, error_message, error_category)`

type PostDb = {
  id: string
  title: string | null
  content: string
  media_ids: string[]
  status: ContentStatus
  scheduled_for: string | null
  timezone: string | null
  zernio_post_id: string | null
  version: number
  sent_version: number | null
  sending_at: string | null
  last_synced_at: string | null
  last_error: string | null
  published_at: string | null
  created_at: string
  updated_at: string
  creator: { full_name: string; email: string } | null
  label_id: string | null
  assignee_id: string | null
  series_id: string | null
  approval: Approval
  approval_decided_at: string | null
  approval_by_name: string | null
  approval_note: string | null
  targets: {
    id: string
    social_account_id: string | null
    zernio_account_id: string
    platform: SocialPlatform
    account_name: string | null
    custom_content: string | null
    custom_media_ids: string[] | null
    settings: unknown
    status: TargetStatus
    platform_post_url: string | null
    error_message: string | null
    error_category: string | null
  }[]
}

function postOf(p: PostDb): PostRow {
  return {
    id: p.id,
    title: p.title,
    content: p.content,
    mediaIds: p.media_ids,
    status: p.status,
    scheduledFor: p.scheduled_for,
    timezone: p.timezone,
    zernioPostId: p.zernio_post_id,
    version: p.version,
    sentVersion: p.sent_version,
    sending: Boolean(p.sending_at && Date.now() - Date.parse(p.sending_at) < 3 * 60 * 1000),
    lastSyncedAt: p.last_synced_at,
    lastError: p.last_error,
    publishedAt: p.published_at,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    createdBy: nameOf(p.creator),
    labelId: p.label_id,
    assigneeId: p.assignee_id,
    seriesId: p.series_id,
    approval: p.approval,
    approvalDecidedAt: p.approval_decided_at,
    approvalBy: p.approval_by_name,
    approvalNote: p.approval_note,
    targets: (p.targets ?? []).map((t) => ({
      id: t.id,
      socialAccountId: t.social_account_id,
      zernioAccountId: t.zernio_account_id,
      platform: t.platform as PostPlatform,
      accountName: t.account_name,
      customContent: t.custom_content,
      customMediaIds: t.custom_media_ids,
      settings: (t.settings ?? {}) as TargetSettings,
      status: t.status,
      url: t.platform_post_url,
      error: t.error_message,
      errorCategory: t.error_category,
    })),
  }
}

export async function getPosts(
  clientId: string,
  opts: { statuses?: ContentStatus[] | null; from?: string; to?: string; limit?: number } = {},
): Promise<PostRow[]> {
  const db = await createSupabaseServerClient()
  let q = db.from("content_posts").select(POST_SELECT).eq("client_id", clientId)
  if (opts.statuses) q = q.in("status", opts.statuses)
  if (opts.from && opts.to) {
    q = q.or(
      `and(scheduled_for.gte.${opts.from},scheduled_for.lt.${opts.to}),and(scheduled_for.is.null,published_at.gte.${opts.from},published_at.lt.${opts.to})`,
    )
  }
  const { data, error } = await q
    .order("scheduled_for", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 300)
  if (error) throw new Error(`Could not load posts: ${error.message}`)
  return ((data ?? []) as unknown as PostDb[]).map(postOf)
}

/** One page of a list, with how many rows match in total. */
export type Page<T> = { rows: T[]; total: number; page: number; pages: number }

/** Makes typed text safe inside a PostgREST `or(...)` filter and an ilike pattern. */
const searchTerm = (q: string | null | undefined) => {
  const t = (q ?? "").replace(/[%_\\,()"*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)
  return t.length >= 2 ? t : null
}

const pastTheEnd = (e: { code?: string; message: string }) => e.code === "PGRST103" || /range not satisfiable/i.test(e.message)

/** The Posts tab: filter, search (text or internal name), one platform, 50 a page. */
export async function getPostsPage(
  clientId: string,
  opts: { statuses?: ContentStatus[] | null; q?: string | null; platform?: PostPlatform | null; page?: number } = {},
): Promise<Page<PostRow>> {
  const db = await createSupabaseServerClient()
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  // A platform filter needs an inner join on the post's accounts; the full list still comes back.
  const select = opts.platform ? `${POST_SELECT}, only:content_post_targets!inner(platform)` : POST_SELECT
  let q = db.from("content_posts").select(select, { count: "exact" }).eq("client_id", clientId)
  if (opts.statuses) q = q.in("status", opts.statuses)
  if (opts.platform) q = q.eq("only.platform", opts.platform)
  const term = searchTerm(opts.q)
  if (term) q = q.or(`content.ilike.%${term}%,title.ilike.%${term}%`)
  const { data, error, count } = await q
    .order("scheduled_for", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  // A page past the end (an old link, or rows deleted since): PostgREST refuses the range.
  if (error && page > 1 && pastTheEnd(error)) return getPostsPage(clientId, { ...opts, page: 1 })
  if (error) throw new Error(`Could not load posts: ${error.message}`)
  const total = count ?? 0
  return { rows: ((data ?? []) as unknown as PostDb[]).map(postOf), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export async function getPost(clientId: string, postId: string): Promise<PostRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return null
  const db = await createSupabaseServerClient()
  const { data } = await db.from("content_posts").select(POST_SELECT).eq("client_id", clientId).eq("id", postId).maybeSingle()
  return data ? postOf(data as unknown as PostDb) : null
}

export type ContentEvent = { id: number; kind: string; at: string; actor: string | null; detail: Record<string, unknown> }

export async function getEvents(kind: "post" | "article", id: string): Promise<ContentEvent[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_events")
    .select("id, kind, at, detail, actor:team_members!content_events_actor_id_fkey(full_name, email)")
    .eq(kind === "post" ? "post_id" : "article_id", id)
    .order("at", { ascending: false })
    .limit(50)
  return (data ?? []).map((e) => ({
    id: e.id,
    kind: e.kind,
    at: e.at,
    actor: nameOf(e.actor),
    detail: (e.detail ?? {}) as Record<string, unknown>,
  }))
}

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

export type ArticleRow = {
  id: string
  title: string
  slug: string | null
  excerpt: string | null
  tags: string[]
  featuredMediaId: string | null
  seoTitle: string | null
  metaDescription: string | null
  focusKeyword: string | null
  keywordId: string | null
  topic: string | null
  author: string | null
  wordCount: number
  status: ContentStatus
  publishAt: string | null
  wpArticleId: string | null
  wpUrl: string | null
  wpStatus: string | null
  siteKind: SiteKind
  gitConnectionId: string | null
  /** The LeadMaker Connector site, the post's ID there and the chosen categories. */
  wpConnectionId: string | null
  wpPostId: number | null
  wpCategories: number[]
  /** owner/repo of the Git site (links to commits). */
  gitRepo: string | null
  gitPath: string | null
  gitCommitSha: string | null
  gitDeployState: "none" | "waiting" | "building" | "live" | "failed"
  gitDeployError: string | null
  gitDeployUrl: string | null
  liveUrl: string | null
  authorName: string | null
  version: number
  sentVersion: number | null
  sending: boolean
  seoPastedAt: string | null
  lastError: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  createdBy: string | null
  labelId: string | null
  assigneeId: string | null
  approval: Approval
  approvalDecidedAt: string | null
  approvalBy: string | null
  approvalNote: string | null
  /** Deleted or unpublished on the client's site (docs/plans/site-sync). */
  removedAt: string | null
  removedHow: "deleted" | "unpublished" | null
  removedBy: string | null
  /** The commit that did it (Git sites). */
  removedRef: string | null
  removedUrl: string | null
  /** When it's deleted here too. */
  deleteAfter: string | null
  siteState: "ok" | "changed" | "not_showing"
  siteCheckedAt: string | null
}

export type ArticleFull = ArticleRow & { bodyHtml: string }

const ARTICLE_SELECT = `id, title, slug, excerpt, tags, featured_media_id, seo_title, meta_description, focus_keyword,
  keyword_id, topic, author, word_count, status, publish_at, wp_article_id, wp_url, wp_status, version, sent_version,
  label_id, assignee_id, approval, approval_decided_at, approval_by_name, approval_note,
  site_kind, git_connection_id, wp_connection_id, wp_post_id, wp_categories, git_path, git_commit_sha, git_deploy_state, git_deploy_error, git_deploy_url, live_url, author_name,
  git:git_connections!content_articles_git_connection_id_fkey(owner, repo, posts_checked_at),
  removed_at, removed_how, removed_by, removed_ref, removed_from, delete_after, site_state, site_checked_at,
  sending_at, seo_pasted_at, last_error, published_at, created_at, updated_at,
  creator:team_members!content_articles_created_by_fkey(full_name, email)`

type ArticleDb = {
  id: string
  title: string
  slug: string | null
  excerpt: string | null
  tags: string[]
  featured_media_id: string | null
  seo_title: string | null
  meta_description: string | null
  focus_keyword: string | null
  keyword_id: string | null
  topic: string | null
  author: string | null
  word_count: number
  status: ContentStatus
  publish_at: string | null
  wp_article_id: string | null
  wp_url: string | null
  wp_status: string | null
  site_kind: string
  git_connection_id: string | null
  wp_connection_id: string | null
  wp_post_id: number | null
  wp_categories: number[]
  git_path: string | null
  git_commit_sha: string | null
  git_deploy_state: "none" | "waiting" | "building" | "live" | "failed"
  git_deploy_error: string | null
  git_deploy_url: string | null
  live_url: string | null
  author_name: string | null
  git: { owner: string; repo: string; posts_checked_at: string | null } | null
  removed_at: string | null
  removed_how: "deleted" | "unpublished" | null
  removed_by: string | null
  removed_ref: string | null
  removed_from: { url?: string } | null
  delete_after: string | null
  site_state: "ok" | "changed" | "not_showing"
  site_checked_at: string | null
  version: number
  sent_version: number | null
  sending_at: string | null
  seo_pasted_at: string | null
  last_error: string | null
  published_at: string | null
  created_at: string
  updated_at: string
  creator: { full_name: string; email: string } | null
  label_id: string | null
  assignee_id: string | null
  approval: Approval
  approval_decided_at: string | null
  approval_by_name: string | null
  approval_note: string | null
  body_html?: string
}

function articleOf(a: ArticleDb): ArticleRow {
  return {
    id: a.id,
    title: a.title,
    slug: a.slug,
    excerpt: a.excerpt,
    tags: a.tags,
    featuredMediaId: a.featured_media_id,
    seoTitle: a.seo_title,
    metaDescription: a.meta_description,
    focusKeyword: a.focus_keyword,
    keywordId: a.keyword_id,
    topic: a.topic,
    author: a.author,
    wordCount: a.word_count,
    status: a.status,
    publishAt: a.publish_at,
    wpArticleId: a.wp_article_id,
    wpUrl: a.wp_url,
    wpStatus: a.wp_status,
    siteKind: siteKindOf(a.site_kind),
    gitConnectionId: a.git_connection_id,
    wpConnectionId: a.wp_connection_id,
    wpPostId: a.wp_post_id,
    wpCategories: a.wp_categories ?? [],
    gitRepo: a.git ? `${a.git.owner}/${a.git.repo}` : null,
    gitPath: a.git_path,
    gitCommitSha: a.git_commit_sha,
    gitDeployState: a.git_deploy_state,
    gitDeployError: a.git_deploy_error,
    gitDeployUrl: a.git_deploy_url,
    liveUrl: a.live_url,
    authorName: a.author_name,
    version: a.version,
    sentVersion: a.sent_version,
    sending: Boolean(a.sending_at && Date.now() - Date.parse(a.sending_at) < 3 * 60 * 1000),
    seoPastedAt: a.seo_pasted_at,
    lastError: a.last_error,
    publishedAt: a.published_at,
    createdAt: a.created_at,
    updatedAt: a.updated_at,
    createdBy: nameOf(a.creator),
    labelId: a.label_id,
    assigneeId: a.assignee_id,
    approval: a.approval,
    approvalDecidedAt: a.approval_decided_at,
    approvalBy: a.approval_by_name,
    approvalNote: a.approval_note,
    removedAt: a.removed_at,
    removedHow: a.removed_how,
    removedBy: a.removed_by,
    removedRef: a.removed_ref,
    removedUrl: a.removed_from?.url ?? null,
    deleteAfter: a.delete_after,
    siteState: a.site_state,
    // Git sites are checked as a whole.
    siteCheckedAt: a.site_kind === "git" ? (a.git?.posts_checked_at ?? null) : a.site_checked_at,
  }
}

export async function getArticles(
  clientId: string,
  opts: { statuses?: ContentStatus[] | null; from?: string; to?: string } = {},
): Promise<ArticleRow[]> {
  const db = await createSupabaseServerClient()
  let q = db.from("content_articles").select(ARTICLE_SELECT).eq("client_id", clientId).is("removed_at", null)
  if (opts.statuses) q = q.in("status", opts.statuses)
  if (opts.from && opts.to) {
    q = q.or(
      `and(publish_at.gte.${opts.from},publish_at.lt.${opts.to}),and(publish_at.is.null,published_at.gte.${opts.from},published_at.lt.${opts.to})`,
    )
  }
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(300)
  if (error) throw new Error(`Could not load articles: ${error.message}`)
  return ((data ?? []) as unknown as ArticleDb[]).map(articleOf)
}

/** The Articles tab: filter, search by title or keyword, newest date first, 50 a page. */
export async function getArticlesPage(
  clientId: string,
  opts: { statuses?: ContentStatus[] | null; q?: string | null; page?: number; removed?: boolean } = {},
): Promise<Page<ArticleRow>> {
  const db = await createSupabaseServerClient()
  const page = Math.max(1, Math.floor(opts.page ?? 1))
  let q = db.from("content_articles").select(ARTICLE_SELECT, { count: "exact" }).eq("client_id", clientId)
  q = opts.removed ? q.not("removed_at", "is", null) : q.is("removed_at", null)
  if (opts.statuses) q = q.in("status", opts.statuses)
  const term = searchTerm(opts.q)
  if (term) q = q.or(`title.ilike.%${term}%,focus_keyword.ilike.%${term}%`)
  // Undated drafts first (still to plan), then by date, newest first.
  const { data, error, count } = await q
    .order("publish_at", { ascending: false, nullsFirst: true })
    .order("updated_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  if (error && page > 1 && pastTheEnd(error)) return getArticlesPage(clientId, { ...opts, page: 1 })
  if (error) throw new Error(`Could not load articles: ${error.message}`)
  const total = count ?? 0
  return { rows: ((data ?? []) as unknown as ArticleDb[]).map(articleOf), total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export async function getArticle(clientId: string, id: string): Promise<ArticleFull | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_articles")
    .select(`${ARTICLE_SELECT}, body_html`)
    .eq("client_id", clientId)
    .eq("id", id)
    .maybeSingle()
  if (!data) return null
  const a = data as unknown as ArticleDb
  return { ...articleOf(a), bodyHtml: a.body_html ?? "" }
}

/**
 * Tracked keywords to pick a focus from, article keywords first (docs/plans/keyword-roles): the
 * role says whether a keyword belongs in an article or on a site page.
 */
export async function getKeywordChoices(clientId: string): Promise<KeywordChoice[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("keywords")
    .select("id, phrase, role, role_page")
    .eq("client_id", clientId)
    .is("archived_at", null)
    .order("phrase")
    .limit(300)
  const order = { article: 0, mixed: 1, page: 2, off_topic: 3 } as const
  return (data ?? [])
    .map((k) => ({ id: k.id, phrase: k.phrase, role: k.role, rolePage: k.role_page }))
    .sort((a, b) => (a.role ? order[ROLE_GROUP[a.role]] : 1.5) - (b.role ? order[ROLE_GROUP[b.role]] : 1.5))
}

export type KeywordChoice = { id: string; phrase: string; role: KeywordRole | null; rolePage: string | null }

/** The language keywords are matched in: the home search location's. */
export async function getKeywordLanguage(clientId: string): Promise<string> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("rank_markets")
    .select("language_code")
    .eq("client_id", clientId)
    .eq("is_home", true)
    .is("archived_at", null)
    .maybeSingle()
  return data?.language_code ?? "en"
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export type MediaRow = {
  id: string
  kind: MediaKind
  mime: string
  fileName: string
  bytes: number
  width: number | null
  height: number | null
  durationS: number | null
  altText: string | null
  title: string | null
  createdAt: string
  createdBy: string | null
  /** Signed for an hour: the image itself, or a video's preview frame. */
  previewUrl: string | null
  usedIn: number
  tags: string[]
}

export async function getMedia(clientId: string): Promise<MediaRow[]> {
  const db = await createSupabaseServerClient()
  const [{ data, error }, usage] = await Promise.all([
    db
      .from("content_media")
      .select("id, kind, mime, file_name, bytes, width, height, duration_s, alt_text, title, tags, storage_path, thumb_path, created_at, creator:team_members!content_media_created_by_fkey(full_name, email)")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(500),
    // How often each file is used, counted in the database (migration 0107).
    db.rpc("content_media_usage", { p_client_id: clientId }),
  ])
  if (error) throw new Error(`Could not load the media library: ${error.message}`)
  const rows = data ?? []
  const used = new Map<string, number>(Object.entries((usage.data ?? {}) as Record<string, number>).map(([k, v]) => [k, Number(v) || 0]))

  const paths = rows.map((m) => (m.kind === "image" ? m.storage_path : m.thumb_path)).filter((p): p is string => Boolean(p))
  const signed = new Map<string, string>()
  if (paths.length) {
    const { data: urls } = await db.storage.from("content-media").createSignedUrls(paths, 60 * 60)
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl)
  }
  return rows.map((m) => ({
    id: m.id,
    kind: m.kind,
    mime: m.mime,
    fileName: m.file_name,
    bytes: m.bytes,
    width: m.width,
    height: m.height,
    durationS: m.duration_s === null ? null : Number(m.duration_s),
    altText: m.alt_text,
    title: m.title,
    createdAt: m.created_at,
    createdBy: nameOf(m.creator),
    previewUrl: signed.get(m.kind === "image" ? m.storage_path : (m.thumb_path ?? "")) ?? null,
    usedIn: used.get(m.id) ?? 0,
    tags: m.tags ?? [],
  }))
}

/**
 * Just-uploaded files as the editors show them, so an upload never needs a page refresh (a
 * refresh can restart an editor whose address changed after its first save, and drop what
 * wasn't saved yet).
 */
export async function getMediaRows(clientId: string, ids: string[]): Promise<MediaRow[]> {
  const want = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 20)
  if (!want.length) return []
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("content_media")
    .select("id, kind, mime, file_name, bytes, width, height, duration_s, alt_text, title, tags, storage_path, thumb_path, created_at, creator:team_members!content_media_created_by_fkey(full_name, email)")
    .eq("client_id", clientId)
    .in("id", want)
  const rows = data ?? []
  const paths = rows.map((m) => (m.kind === "image" ? m.storage_path : m.thumb_path)).filter((p): p is string => Boolean(p))
  const signed = new Map<string, string>()
  if (paths.length) {
    const { data: urls } = await db.storage.from("content-media").createSignedUrls(paths, 60 * 60)
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl)
  }
  return rows.map((m) => ({
    id: m.id,
    kind: m.kind,
    mime: m.mime,
    fileName: m.file_name,
    bytes: m.bytes,
    width: m.width,
    height: m.height,
    durationS: m.duration_s === null ? null : Number(m.duration_s),
    altText: m.alt_text,
    title: m.title,
    createdAt: m.created_at,
    createdBy: nameOf(m.creator),
    previewUrl: signed.get(m.kind === "image" ? m.storage_path : (m.thumb_path ?? "")) ?? null,
    usedIn: 0,
    tags: m.tags ?? [],
  }))
}

/** True when posts or articles are waiting on Zernio and the page should look again soon. */
export async function needsReconcile(clientId: string): Promise<boolean> {
  const db = await createSupabaseServerClient()
  const stale = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const staleSend = new Date(Date.now() - RECHECK_OPEN_MS).toISOString()
  const past = new Date(Date.now() - 2 * 60 * 1000).toISOString()
  const [p, a] = await Promise.all([
    db
      .from("content_posts")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .in("status", ["scheduled", "publishing"])
      .not("zernio_post_id", "is", null)
      // "Publish now" posts have no scheduled time.
      .or(`scheduled_for.is.null,scheduled_for.lt.${past}`)
      .or(`last_synced_at.is.null,last_synced_at.lt.${staleSend}`),
    db
      .from("content_articles")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("status", "scheduled")
      .lt("publish_at", past)
      .or(`last_synced_at.is.null,last_synced_at.lt.${stale}`),
  ])
  return (p.count ?? 0) + (a.count ?? 0) > 0
}
