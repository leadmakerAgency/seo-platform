import "server-only"

import { LINK_LABELS } from "@/features/backlinks/links/check-view"
import { POST_TYPE_LABELS, type PostType } from "@/features/backlinks/links/constants"
import { addMonths, formatMonth } from "@/lib/dates"
import { DELIVERABLE_META, DELIVERABLES } from "@/features/overview/constants"

import type {
  BacklinksSection,
  ContentSection,
  NextSection,
  ReportData,
  ReviewsSection,
  SocialSection,
  WorkSection,
} from "../types"
import { type Db, hostOf, type MonthRange, PLATFORM_LABELS, phoenixDay, round } from "./shared"

export async function gatherClient(db: Db, clientId: string, month: string): Promise<ReportData["client"]> {
  const { data: c, error } = await db
    .from("clients")
    .select("name, city, region, website, started_on, owner:team_members!clients_owner_id_fkey(full_name, email)")
    .eq("id", clientId)
    .single()
  if (error || !c) throw new Error(`Could not read the client: ${error?.message ?? "not found"}`)
  const { data: bp } = await db
    .from("client_business_profiles")
    .select("business_name, city, region, website")
    .eq("client_id", clientId)
    .maybeSingle()
  let monthNumber = 1
  if (c.started_on) {
    const [sy, sm] = c.started_on.split("-").map(Number)
    const [y, m] = month.split("-").map(Number)
    monthNumber = Math.max(1, (y - sy) * 12 + (m - sm) + 1)
  }
  const owner = c.owner as { full_name: string; email: string } | null
  return {
    name: bp?.business_name?.trim() || c.name,
    city: bp?.city || c.city,
    region: bp?.region || c.region,
    website: bp?.website || c.website,
    monthNumber,
    manager: owner ? { name: owner.full_name?.trim() || "", email: owner.email } : null,
  }
}

const KIND_LABELS: Record<string, string | null> = {
  follow: "Followed link",
  nofollow: "Nofollow link",
  mixed: "Mixed",
  varies: "Varies",
  none: "Listing, no link",
  unknown: null,
}

/** The month's weekly posts that count: totals by type, and the best ones to show. */
async function weeklyBacklinks(db: Db, clientId: string, r: MonthRange) {
  const { data, error } = await db
    .from("backlink_posts")
    .select("type, site_name, live_url, live_on, link_state, page_state, site:backlink_post_sites(on_topic)")
    .eq("client_id", clientId)
    .eq("counted", true)
    .gte("live_on", r.from)
    .lte("live_on", r.to)
    .order("live_on")
    .limit(500)
  if (error) throw new Error(`Could not read weekly links: ${error.message}`)
  const score = (p: (typeof data)[number]) =>
    (p.site?.on_topic ? 2 : 0) + (p.link_state === "followed" ? 1 : 0) - (p.page_state === "gone" ? 4 : 0)
  return {
    live: data.length,
    byType: (Object.keys(POST_TYPE_LABELS) as PostType[])
      .map((t) => ({ label: POST_TYPE_LABELS[t], count: data.filter((p) => p.type === t).length }))
      .filter((t) => t.count > 0),
    best: data
      .filter((p) => p.live_url && /^https?:\/\//i.test(p.live_url) && p.live_on)
      .sort((a, b) => score(b) - score(a))
      .slice(0, 10)
      .map((p) => ({
        site: p.site_name.slice(0, 120),
        type: POST_TYPE_LABELS[p.type],
        kind: p.link_state ? (LINK_LABELS[p.link_state] ?? null) : null,
        date: p.live_on!,
        url: p.live_url!.slice(0, 500),
      })),
  }
}

export async function gatherBacklinks(db: Db, clientId: string, r: MonthRange): Promise<BacklinksSection> {
  const [monthRes, totalRes, targetRes, weekly, weeklyTotal] = await Promise.all([
    db
      .from("backlink_submissions")
      .select(
        "status, live_on, submitted_on, listing_url, link_kind, catalog:backlink_catalog(name, home_url), directory:directories(name, domain)",
      )
      .eq("client_id", clientId)
      .or(`and(live_on.gte.${r.from},live_on.lte.${r.to}),and(submitted_on.gte.${r.from},submitted_on.lte.${r.to})`)
      .order("live_on", { ascending: true, nullsFirst: false })
      .limit(200),
    db
      .from("backlink_submissions")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("status", "live")
      .lte("live_on", r.to),
    monthTargets(db, clientId, r.month),
    weeklyBacklinks(db, clientId, r),
    db
      .from("backlink_posts")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("counted", true)
      .lte("live_on", r.to),
  ])
  if (monthRes.error) throw new Error(`Could not read backlinks: ${monthRes.error.message}`)

  const rows = (monthRes.data ?? []).map((s) => {
    const catalog = s.catalog as { name: string | null; home_url: string | null } | null
    const dir = s.directory as { name: string | null; domain: string | null } | null
    const live = s.status === "live" && s.live_on && s.live_on >= r.from && s.live_on <= r.to
    return {
      site: (catalog?.name || dir?.name || dir?.domain || hostOf(s.listing_url) || hostOf(catalog?.home_url) || "Listing").slice(0, 120),
      kind: s.link_kind ? (KIND_LABELS[s.link_kind] ?? null) : null,
      status: live ? "Live" : s.status === "live" ? "Live" : "Submitted",
      date: live ? s.live_on : s.submitted_on,
      url: live && s.listing_url && /^https:\/\//.test(s.listing_url) ? s.listing_url.slice(0, 500) : null,
    }
  })
  const oneTime = rows.filter((x) => x.status === "Live").length
  const submitted = rows.length - oneTime
  const live = oneTime + weekly.live
  const any = rows.length > 0 || weekly.live > 0
  return {
    state: any ? "ok" : "no_data",
    note: any ? null : "No backlinks were submitted or went live this month.",
    live,
    target: targetRes.get("backlinks") || null,
    submitted,
    totalLive: (totalRes.count ?? oneTime) + (weeklyTotal.count ?? weekly.live),
    ...(weekly.live > 0 ? { weekly: { ...weekly, oneTime } } : {}),
    rows: rows.sort((a, b) => (a.status === b.status ? (a.date ?? "").localeCompare(b.date ?? "") : a.status === "Live" ? -1 : 1)),
  }
}

export async function gatherContent(
  db: Db,
  clientId: string,
  r: MonthRange,
  extra: { googleEnd: Map<string, number | null>; pageClicks: Map<string, number> | null },
): Promise<ContentSection> {
  const { data, error } = await db
    .from("content_articles")
    .select("title, live_url, wp_url, git_deploy_url, focus_keyword, keyword_id, published_at, keyword:keywords(phrase)")
    .eq("client_id", clientId)
    .eq("status", "published")
    .gte("published_at", r.startTs)
    .lt("published_at", r.endTs)
    .order("published_at")
  if (error) throw new Error(`Could not read articles: ${error.message}`)
  const norm = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").toLowerCase()
  const clicksByUrl = new Map([...(extra.pageClicks ?? new Map()).entries()].map(([u, c]) => [norm(u), c]))

  const articles = (data ?? []).map((a) => {
    const url = a.live_url || a.wp_url || a.git_deploy_url || null
    const kw = (a.keyword as { phrase: string } | null)?.phrase ?? a.focus_keyword ?? null
    return {
      title: a.title.slice(0, 200),
      url: url && /^https?:\/\//.test(url) ? url.slice(0, 500) : null,
      publishedOn: a.published_at ? phoenixDay(a.published_at) : null,
      keyword: kw ? kw.slice(0, 120) : null,
      position: a.keyword_id ? (extra.googleEnd.get(a.keyword_id) ?? null) : null,
      clicks: url && extra.pageClicks ? (clicksByUrl.get(norm(url)) ?? 0) : null,
    }
  })
  return {
    state: articles.length ? "ok" : "no_data",
    note: articles.length ? null : "No articles were published this month.",
    articles,
  }
}

export async function gatherSocial(db: Db, clientId: string, r: MonthRange): Promise<SocialSection> {
  const { data, error } = await db
    .from("content_post_targets")
    .select("platform")
    .eq("client_id", clientId)
    .eq("status", "published")
    .gte("published_at", r.startTs)
    .lt("published_at", r.endTs)
    .limit(2000)
  if (error) throw new Error(`Could not read posts: ${error.message}`)
  const counts = new Map<string, number>()
  for (const t of data ?? []) counts.set(t.platform, (counts.get(t.platform) ?? 0) + 1)
  const channels = [...counts.entries()]
    .map(([platform, posts]) => ({ platform, label: PLATFORM_LABELS[platform] ?? platform, posts }))
    .sort((a, b) => b.posts - a.posts)
  return {
    state: channels.length ? "ok" : "no_data",
    note: channels.length ? null : "No social or Google posts went out this month.",
    channels,
    reach: "not_tracked",
  }
}

export async function gatherReviews(db: Db, clientId: string, r: MonthRange): Promise<ReviewsSection> {
  const [reviewsRes, requestsRes, feedbackRes] = await Promise.all([
    db
      .from("reviews")
      .select("rating, posted_at, has_reply")
      .eq("client_id", clientId)
      .is("deleted_at", null)
      .lt("posted_at", r.endTs)
      .limit(5000),
    db
      .from("review_requests")
      .select("opened_at, rating, google_clicked_at")
      .eq("client_id", clientId)
      .gte("sent_at", r.startTs)
      .lt("sent_at", r.endTs)
      .limit(5000),
    db
      .from("review_requests")
      .select("feedback_handled_at")
      .eq("client_id", clientId)
      .gte("feedback_at", r.startTs)
      .lt("feedback_at", r.endTs)
      .limit(1000),
  ])
  if (reviewsRes.error) throw new Error(`Could not read reviews: ${reviewsRes.error.message}`)
  const all = (reviewsRes.data ?? []).filter((x) => x.posted_at)
  const avg = (list: { rating: number | null }[]) => {
    const rated = list.filter((x) => x.rating !== null)
    return rated.length ? round(rated.reduce((a, x) => a + (x.rating ?? 0), 0) / rated.length, 1) : null
  }
  const before = all.filter((x) => x.posted_at! < r.startTs)
  const fresh = all.filter((x) => x.posted_at! >= r.startTs)
  const requests = requestsRes.data ?? []
  const feedback = feedbackRes.data ?? []
  const anything = all.length > 0 || requests.length > 0 || feedback.length > 0
  return {
    state: anything ? "ok" : "no_data",
    note: anything ? null : "No reviews and no review requests yet.",
    newReviews: fresh.length,
    newAverage: avg(fresh),
    ratingStart: avg(before),
    ratingEnd: avg(all),
    total: all.length,
    replied: fresh.filter((x) => x.has_reply).length,
    requestsSent: requests.length,
    requestsOpened: requests.filter((x) => x.opened_at).length,
    requestsRated: requests.filter((x) => x.rating !== null).length,
    googleClicks: requests.filter((x) => x.google_clicked_at).length,
    feedback: feedback.length,
    feedbackHandled: feedback.filter((x) => x.feedback_handled_at).length,
  }
}

const WP_CHANGE_LINES: Record<string, (n: number) => string> = {
  seo: (n) => `Improved the Google title and description on ${n} ${n === 1 ? "page" : "pages"}`,
  redirect: (n) => `Set up ${n} ${n === 1 ? "redirect" : "redirects"} so old links keep working`,
  schema: () => "Added business details for Google (LocalBusiness schema)",
}

/** The month's targets: its plan (client_month_plans), else the client's targets today. */
async function monthTargets(db: Db, clientId: string, month: string): Promise<Map<string, number>> {
  const { data: plans } = await db.from("client_month_plans").select("kind, target").eq("client_id", clientId).eq("month", month)
  if (plans?.length) return new Map(plans.map((p) => [p.kind, p.target]))
  const { data: c } = await db
    .from("clients")
    .select("backlinks_target, articles_target, gbp_posts_target, review_requests_target, ai_fixes_target")
    .eq("id", clientId)
    .single()
  return new Map(DELIVERABLES.map((k) => [k, c ? (c[DELIVERABLE_META[k].target] as number) : 0]))
}

export async function gatherWork(db: Db, clientId: string, r: MonthRange): Promise<WorkSection> {
  // client_month_progress needs a signed-in person; the job reads the same plan and ledger itself.
  const [targets, itemsRes, wpRes] = await Promise.all([
    monthTargets(db, clientId, r.month),
    db
      .from("work_items")
      .select("kind, quantity, delivered_on, title")
      .eq("client_id", clientId)
      .eq("month", r.month)
      .order("delivered_on")
      .limit(500),
    db
      .from("wp_changes")
      .select("kind, applied_at, reverts_change_id, reverted_by_change_id")
      .eq("client_id", clientId)
      .eq("status", "applied")
      .gte("applied_at", r.startTs)
      .lt("applied_at", r.endTs)
      .limit(1000),
  ])
  if (itemsRes.error) throw new Error(`Could not read delivered work: ${itemsRes.error.message}`)

  const done = new Map<string, number>()
  for (const w of itemsRes.data ?? []) done.set(w.kind, (done.get(w.kind) ?? 0) + w.quantity)
  const progress = DELIVERABLES.map((kind) => ({
    kind,
    label: DELIVERABLE_META[kind].label,
    target: targets.get(kind) ?? 0,
    done: done.get(kind) ?? 0,
  })).filter((p) => p.target > 0 || p.done > 0)

  const items: WorkSection["items"] = (itemsRes.data ?? []).map((w) => ({
    date: w.delivered_on,
    area: DELIVERABLE_META[w.kind]?.label ?? w.kind,
    work: (w.quantity > 1 ? `${w.title} (×${w.quantity})` : w.title).slice(0, 300),
  }))

  // Website changes: grouped per kind and day, leaving out undo pairs.
  const kept = (wpRes.data ?? []).filter((c) => !c.reverts_change_id && !c.reverted_by_change_id)
  const byKindDay = new Map<string, number>()
  for (const c of kept) {
    const key = `${c.kind}|${phoenixDay(c.applied_at!)}`
    byKindDay.set(key, (byKindDay.get(key) ?? 0) + 1)
  }
  for (const [key, n] of byKindDay) {
    const [kind, date] = key.split("|")
    const line = WP_CHANGE_LINES[kind]
    if (line) items.push({ date, area: "Website", work: line(n) })
  }
  items.sort((a, b) => a.date.localeCompare(b.date))

  return {
    state: items.length || progress.some((p) => p.done > 0) ? "ok" : "no_data",
    note: items.length ? null : "No work was logged for this month.",
    progress,
    items: items.slice(0, 120),
  }
}

export async function gatherNext(db: Db, clientId: string, r: MonthRange): Promise<NextSection> {
  const next = addMonths(r.month, 1)
  const { data: c } = await db
    .from("clients")
    .select("backlinks_target, articles_target, gbp_posts_target, review_requests_target, ai_fixes_target, keywords_target")
    .eq("id", clientId)
    .single()
  const targets = c
    ? [
        { label: "Keywords tracked", target: c.keywords_target },
        ...DELIVERABLES.map((k) => ({ label: DELIVERABLE_META[k].label, target: c[DELIVERABLE_META[k].target] as number })),
      ].filter((t) => t.target > 0)
    : []
  return { state: targets.length ? "ok" : "no_data", note: null, month: formatMonth(next, true), targets }
}
