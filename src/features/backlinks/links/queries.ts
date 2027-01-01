import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { RejectReason } from "../constants"
import { displayHost } from "../site-key"
import { countryName } from "@/lib/countries"
import { agencyToday } from "@/lib/dates"
import { snapshotOf } from "../brief"
import { forTab, matchCatalog, matchContext, weeklyOrder, type Match, type MatchContext } from "../manual/match"
import { getCatalog, type LoginOption, type MemberOption } from "../manual/queries"
import { targetOf } from "../setup"
import type { LinksKind, PostSiteStatus, PostStatus, PostType, SearchMode } from "./constants"
import type { Evidence } from "./page-check"
import type { ReportLink } from "./sheet"
import type { SharePage } from "./plan"
import { liveLinkKey } from "./url"

/** Reads for the One-time and Weekly tabs. Everything goes through RLS (VAs see only their clients). */

export type WeeklySite = {
  id: string
  status: PostSiteStatus
  /** The topic place when there is one, else the site. */
  name: string
  /** The site it's on, e.g. "reddit.com". */
  site: string
  spaceName: string | null
  spaceKey: string
  spaceUrl: string | null
  /** Where to open it. */
  url: string
  postTypes: PostType[]
  foundIn: SearchMode[]
  rankStandard: number | null
  rankAi: number | null
  filterReason: string | null
  rejectReason: RejectReason | null
  rejectNote: string | null
  topicFit: number | null
  countryFit: number | null
  verdict: string | null
  /** The page was opened once; until then the verdict comes from the search result alone. */
  checkedPage: boolean
  evidence: Evidence[]
  matches: string | null
  why: string | null
  rulesNote: string | null
  rulesUrl: string | null
  notes: string | null
  minGapDays: number
  maxPerWeek: number
  login: { id: string; siteName: string; username: string; has2fa: boolean } | null
  /** Written once in the catalog, for every client that posts there. */
  howTo: string | null
  warnings: string | null
  authority: number | null
  authorityStatus: string | null
  spam: number | null
  createdAt: string
}

const PAGE = 1000

export async function getWeeklySites(clientId: string): Promise<WeeklySite[]> {
  const supabase = await createSupabaseServerClient()
  const read = (from: number) =>
    supabase
      .from("backlink_post_sites")
      .select(
        "id, status, space_name, space_key, space_url, post_types, found_in, rank_standard, rank_ai, filter_reason, reject_reason, reject_note, topic_fit, country_fit, verdict, checked_page, evidence, matches, why, rules_note, rules_url, notes, min_gap_days, max_per_week, found_url, created_at, login:client_logins(id, site_name, username, has_2fa), catalog:backlink_catalog(how_to, warnings), directory:directories!inner(name, site_key, authority, authority_status, spam_score)",
      )
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1)

  const rows: NonNullable<Awaited<ReturnType<typeof read>>["data"]> = []
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error } = await read(from)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < PAGE) break
  }

  return rows.map((r) => {
    const d = r.directory
    const site = displayHost(d.site_key)
    return {
      id: r.id,
      status: r.status,
      name: r.space_name ?? d.name,
      site,
      spaceName: r.space_name,
      spaceKey: r.space_key,
      spaceUrl: r.space_url,
      url: r.space_url ?? r.found_url ?? `https://${d.site_key}`,
      postTypes: r.post_types,
      foundIn: r.found_in as SearchMode[],
      rankStandard: r.rank_standard,
      rankAi: r.rank_ai,
      filterReason: r.filter_reason,
      rejectReason: r.reject_reason,
      rejectNote: r.reject_note,
      topicFit: r.topic_fit,
      countryFit: r.country_fit,
      verdict: r.verdict,
      checkedPage: r.checked_page,
      evidence: Array.isArray(r.evidence) ? (r.evidence as unknown as Evidence[]) : [],
      matches: r.matches,
      why: r.why,
      rulesNote: r.rules_note,
      rulesUrl: r.rules_url,
      notes: r.notes,
      minGapDays: r.min_gap_days,
      maxPerWeek: r.max_per_week,
      login: r.login && { id: r.login.id, siteName: r.login.site_name, username: r.login.username, has2fa: r.login.has_2fa },
      howTo: r.catalog?.how_to ?? null,
      warnings: r.catalog?.warnings ?? null,
      authority: d.authority,
      authorityStatus: d.authority_status,
      spam: d.spam_score,
      createdAt: r.created_at,
    }
  })
}

export type WeeklyPost = {
  id: string
  siteId: string | null
  siteName: string
  type: PostType
  status: PostStatus
  weekStart: string
  title: string | null
  brief: string | null
  draft: string | null
  /** What to look at in an AI text before posting, until someone ticks it off. */
  draftNotes: string[]
  /** The article it shares, and the image to post (from the client's library). */
  articleId: string | null
  mediaId: string | null
  targetUrl: string | null
  anchor: string | null
  assignedTo: { id: string; name: string } | null
  dueOn: string | null
  liveUrl: string | null
  liveOn: string | null
  /** Counted in the month's delivered work (set by the database). */
  counted: boolean
  costUsd: number | null
  /** How long it took, when someone wrote it down. */
  minutes: number | null
  notes: string | null
}

/** Every weekly post of the client, newest week first. */
export async function getWeeklyPosts(clientId: string): Promise<WeeklyPost[]> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("backlink_posts")
    .select(
      "id, post_site_id, site_name, type, status, week_start, title, brief, draft, draft_note, article_id, media_id, target_url, anchor, due_on, live_url, live_on, counted, cost_usd, minutes, notes, assignee:team_members!backlink_posts_assigned_to_fkey(id, full_name, email)",
    )
    .eq("client_id", clientId)
    .order("week_start", { ascending: false })
    .order("created_at")
    .limit(1000)
  if (error) throw new Error(error.message)
  return data.map((r) => ({
    id: r.id,
    siteId: r.post_site_id,
    siteName: r.site_name,
    type: r.type,
    status: r.status,
    weekStart: r.week_start,
    title: r.title,
    brief: r.brief,
    draft: r.draft,
    draftNotes: r.draft_note?.split("\n").filter(Boolean) ?? [],
    articleId: r.article_id,
    mediaId: r.media_id,
    targetUrl: r.target_url,
    anchor: r.anchor,
    assignedTo: r.assignee && { id: r.assignee.id, name: r.assignee.full_name?.trim() || r.assignee.email },
    dueOn: r.due_on,
    liveUrl: r.live_url,
    liveOn: r.live_on,
    counted: r.counted,
    costUsd: r.cost_usd === null ? null : Number(r.cost_usd),
    minutes: r.minutes,
    notes: r.notes,
  }))
}

/** What the week's work list needs besides the sites and posts. */
export async function getWeeklyWorkOptions(clientId: string): Promise<{
  target: number
  website: string | null
  logins: LoginOption[]
  members: MemberOption[]
  /** VAs with a task for this client, the latest first: who a planned week goes to. */
  workers: string[]
}> {
  const supabase = await createSupabaseServerClient()
  const [{ data: c }, { data: logins }, { data: members }, { data: tasks }] = await Promise.all([
    supabase.from("clients").select("website, weekly_links_target").eq("id", clientId).single(),
    supabase.from("client_logins").select("id, site_name, site_url, username, has_2fa").eq("client_id", clientId).order("site_name"),
    supabase
      .from("team_members")
      .select("id, full_name, email, role")
      .eq("status", "active")
      .in("role", ["admin", "manager", "va"])
      .order("full_name"),
    supabase
      .from("task_clients")
      .select("task:tasks!inner(assignee_id, created_at)")
      .eq("client_id", clientId)
      .not("task.assignee_id", "is", null)
      .limit(200),
  ])
  const vas = new Set((members ?? []).filter((m) => m.role === "va").map((m) => m.id))
  const workers = (tasks ?? [])
    .map((t) => t.task)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .flatMap((t) => (t.assignee_id && vas.has(t.assignee_id) ? [t.assignee_id] : []))
  return {
    target: c?.weekly_links_target ?? 0,
    website: c?.website ?? null,
    logins: (logins ?? []).map((l) => ({ id: l.id, siteName: l.site_name, siteUrl: l.site_url, username: l.username, has2fa: l.has_2fa })),
    members: (members ?? []).map((m) => ({ id: m.id, name: m.full_name?.trim() || m.email, role: m.role })),
    workers: [...new Set(workers)],
  }
}

const SHARE_PAGES = 150

/** What the client has to share, the newest first: articles published from Content, then the other posts on the site. */
export async function getSharePages(clientId: string): Promise<SharePage[]> {
  const supabase = await createSupabaseServerClient()
  const [articles, posts] = await Promise.all([
    supabase
      .from("content_articles")
      .select("id, title, live_url, wp_url, featured_media_id")
      .eq("client_id", clientId)
      .eq("status", "published")
      .is("removed_at", null)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(SHARE_PAGES),
    supabase
      .from("site_pages")
      .select("url, h1, seo_title")
      .eq("client_id", clientId)
      .eq("kind", "post")
      .eq("state", "ok")
      .eq("noindex", false)
      .is("hidden_at", null)
      .order("first_seen_at", { ascending: false })
      .order("url")
      .limit(SHARE_PAGES),
  ])
  if (articles.error) throw new Error(articles.error.message)
  if (posts.error) throw new Error(posts.error.message)
  const out: SharePage[] = []
  const seen = new Set<string>()
  const add = (p: SharePage) => {
    const key = liveLinkKey(p.url)
    if (!key || !p.title.trim() || seen.has(key)) return
    seen.add(key)
    out.push(p)
  }
  for (const a of articles.data) {
    const url = a.live_url ?? a.wp_url
    if (url) add({ articleId: a.id, url, title: a.title, imageId: a.featured_media_id })
  }
  for (const p of posts.data) add({ articleId: null, url: p.url, title: p.h1 ?? p.seo_title ?? "", imageId: null })
  return out.slice(0, SHARE_PAGES)
}

export type PinToAdd = { id: string; title: string; url: string; link: string; publishedOn: string }

/**
 * Pins that Content published in the last 60 days with a link to the client's site, and that aren't
 * in the report yet. `known` holds the addresses already saved, so a Pin pasted by hand isn't offered.
 */
export async function getPinsToAdd(clientId: string, website: string | null, known: Set<string>): Promise<PinToAdd[]> {
  const own = liveLinkKey(website)?.split(/[/?]/)[0]
  if (!own) return []
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("content_post_targets")
    .select("id, platform_post_url, published_at, settings, post:content_posts!inner(title, content), saved:backlink_posts(id)")
    .eq("client_id", clientId)
    .eq("platform", "pinterest")
    .eq("status", "published")
    .not("platform_post_url", "is", null)
    .gte("published_at", new Date(Date.now() - 60 * 86_400_000).toISOString())
    .order("published_at", { ascending: false })
    .limit(50)
  if (error) throw new Error(error.message)
  return data.flatMap((t) => {
    const s = (t.settings ?? {}) as { link?: unknown; title?: unknown }
    const link = typeof s.link === "string" ? s.link : ""
    const host = liveLinkKey(link)?.split(/[/?]/)[0] ?? ""
    const key = liveLinkKey(t.platform_post_url)
    if (!key || known.has(key) || t.saved.length > 0 || !t.platform_post_url || !t.published_at) return []
    if (host !== own && !host.endsWith(`.${own}`)) return []
    const title = (typeof s.title === "string" && s.title.trim()) || t.post.title?.trim() || t.post.content.replace(/\s+/g, " ").trim()
    return [{ id: t.id, title: title.slice(0, 120) || "Pin", url: t.platform_post_url, link, publishedOn: agencyToday(new Date(t.published_at)) }]
  })
}

/** The catalog's weekly sites, matched to this client's setup, the most related first. */
export async function getWeeklyCatalog(clientId: string): Promise<{ matches: Match[]; context: MatchContext }> {
  const supabase = await createSupabaseServerClient()
  const [catalog, { data: brief }, { data: setup }, { data: client }, { data: profile }] = await Promise.all([
    getCatalog(),
    supabase.from("backlink_briefs").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.rpc("backlink_setup", { p_client_id: clientId }),
    supabase.from("clients").select("industry").eq("id", clientId).maybeSingle(),
    supabase
      .from("client_business_profiles")
      .select("primary_category, other_categories, services, street, service_area_business")
      .eq("client_id", clientId)
      .maybeSingle(),
  ])
  const targets = ((setup as Record<string, unknown> | null)?.targets as Record<string, unknown>[] | null) ?? []
  const context = matchContext({
    brief: snapshotOf(brief),
    countries: targets.map(targetOf).filter((t) => t.active).map((t) => t.countryIso),
    industry: client?.industry ?? null,
    profile,
  })
  return { matches: weeklyOrder(matchCatalog(forTab(catalog, "weekly"), context, countryName), context), context }
}

/**
 * The number on each tab: what waits for a decision there (Standard, AI), or what there is to work
 * on (Manual: open listings, and the sites the client posts on).
 */
export async function getLinkTabCounts(
  clientId: string,
  mode: SearchMode,
): Promise<Record<LinksKind, number>> {
  const supabase = await createSupabaseServerClient()
  const head = { count: "exact", head: true } as const
  const weekly = supabase.from("backlink_post_sites").select("id", head).eq("client_id", clientId)
  const [onetime, week] = await Promise.all([
    mode === "standard"
      ? supabase
          .from("backlink_opportunities")
          .select("id", head)
          .eq("client_id", clientId)
          .eq("status", "pending_review")
          .in("source", ["search", "ai_visibility"])
      : mode === "ai"
        ? supabase
            .from("ai_link_prospects")
            .select("id", head)
            .eq("client_id", clientId)
            .eq("status", "pending_review")
        : supabase
            .from("backlink_submissions")
            .select("id", head)
            .eq("client_id", clientId)
            .in("status", ["todo", "doing", "submitted", "blocked"]),
    mode === "standard"
      ? weekly.eq("status", "suggested").not("rank_standard", "is", null)
      : mode === "ai"
        ? weekly.eq("status", "suggested").not("rank_ai", "is", null)
        : weekly.eq("status", "active"),
  ])
  if (onetime.error) throw new Error(onetime.error.message)
  if (week.error) throw new Error(week.error.message)
  return { onetime: onetime.count ?? 0, weekly: week.count ?? 0 }
}

// ---------------------------------------------------------------------------
// Link report
// ---------------------------------------------------------------------------

/** The most links link_report gives back; "All time" of a big client says so on the page. */
export const REPORT_MAX = 5000

/** Every live link of a period, from Weekly, One-time and pasted or imported lists. */
export async function getReportLinks(clientId: string, from: string, to: string): Promise<ReportLink[]> {
  const supabase = await createSupabaseServerClient()
  const read = (at: number) =>
    supabase.rpc("link_report", { p_client_id: clientId, p_from: from, p_to: to }).range(at, at + PAGE - 1)
  const rows: NonNullable<Awaited<ReturnType<typeof read>>["data"]> = []
  for (let at = 0; at < REPORT_MAX; at += PAGE) {
    const { data, error } = await read(at)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < PAGE) break
  }
  const people = [...new Set(rows.map((r) => r.assigned_to ?? r.created_by).filter(Boolean))]
  const { data: members } = people.length
    ? await supabase.from("team_members").select("id, full_name, email").in("id", people)
    : { data: [] }
  const name = new Map((members ?? []).map((m) => [m.id, m.full_name?.trim() || m.email]))
  return rows.map((r) => ({
    source: r.source as ReportLink["source"],
    id: r.id,
    sheet: r.sheet as ReportLink["sheet"],
    siteName: r.site_name,
    title: r.title,
    url: r.url,
    liveOn: r.live_on,
    targetUrl: r.target_url,
    gone: r.gone,
    madeBy: r.made_by as ReportLink["madeBy"],
    counted: r.counted,
    onTopic: r.on_topic,
    ownSite: r.own_site,
    minutes: r.minutes,
    who: name.get(r.assigned_to ?? r.created_by) ?? null,
    pageState: r.page_state,
    linkState: r.link_state,
    indexable: r.indexable,
    checkedAt: r.checked_at,
    checkNote: r.check_note,
    confirmedAt: r.confirmed_at,
    checkFails: r.check_fails,
  }))
}

export type LinkImport = {
  id: string
  fileName: string | null
  madeBy: "team" | "vendor"
  added: number
  createdAt: string
  by: string | null
  undone: boolean
}

/** The latest lists of links that were pasted or imported. */
export async function getLinkImports(clientId: string): Promise<LinkImport[]> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("backlink_link_imports")
    .select("id, file_name, made_by, added, created_at, undone_at, author:team_members!backlink_link_imports_created_by_fkey(full_name, email)")
    .eq("client_id", clientId)
    .gt("added", 0)
    .order("created_at", { ascending: false })
    .limit(20)
  if (error) throw new Error(error.message)
  return data.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    madeBy: r.made_by as LinkImport["madeBy"],
    added: r.added,
    createdAt: r.created_at,
    by: r.author && (r.author.full_name?.trim() || r.author.email),
    undone: r.undone_at !== null,
  }))
}

/** The keys (liveLinkKey) of every link this client has, so a preview can mark what is saved already. */
export async function getSavedLinkKeys(clientId: string): Promise<string[]> {
  const supabase = await createSupabaseServerClient()
  const out: string[] = []
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await supabase
      .from("backlink_posts")
      .select("live_key")
      .eq("client_id", clientId)
      .not("live_key", "is", null)
      .order("id")
      .range(at, at + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...data.flatMap((r) => r.live_key ?? []))
    if (data.length < PAGE) break
  }
  const { data, error } = await supabase
    .from("backlink_submissions")
    .select("listing_url")
    .eq("client_id", clientId)
    .eq("status", "live")
  if (error) throw new Error(error.message)
  return [...out, ...data.flatMap((r) => liveLinkKey(r.listing_url) ?? [])]
}

export async function getClientWebsite(clientId: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase.from("clients").select("website").eq("id", clientId).maybeSingle()
  return data?.website ?? null
}
