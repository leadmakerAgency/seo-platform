import { addDays } from "@/lib/dates"
import { WEEKLY_POST_TYPES, type PostSiteStatus, type PostStatus, type PostType } from "./constants"
import { liveLinkKey } from "./url"
import { firstFit, ON_TOPIC_SHARE } from "./week"

/**
 * "Plan this week" (plan 13, Phase 8): picks the sites, the kind of post and the page to share for
 * the lines that are still missing. Pure: the dialog shows the result, a person can change it, and
 * plan_backlink_week checks every line again when it's saved.
 */

export type PlanSite = {
  id: string
  name: string
  status: PostSiteStatus
  postTypes: PostType[]
  topicFit: number | null
  verdict: string | null
  minGapDays: number
  maxPerWeek: number
}

export type PlanPost = {
  id: string
  siteId: string | null
  type: PostType
  status: PostStatus
  weekStart: string
  liveOn: string | null
  articleId: string | null
  targetUrl: string | null
}

/** Something of the client's worth sharing: a published article, or a post on their site. */
export type SharePage = {
  /** Empty when the post is on the site but wasn't written here. */
  articleId: string | null
  url: string
  title: string
  /** The article's main image, for image posts. */
  imageId: string | null
}

export type PlanLine = {
  siteId: string
  siteName: string
  onTopic: boolean
  type: PostType
  title: string
  articleId: string | null
  targetUrl: string | null
  mediaId: string | null
  dueOn: string
}

export type WeekPlan = {
  lines: PlanLine[]
  /** How many sites are missing for the number asked. */
  missing: number
  /** Free sites left out because they'd push the week under the on-topic share. */
  general: number
  /** Approved sites that can't be used this week yet: posted on too recently, or already planned. */
  resting: number
}

const isOnTopic = (s: { topicFit: number | null } | undefined) => (s?.topicFit ?? 0) >= 4

/** A video or a document has to be made first, so they're planned only where nothing else fits. */
const NEEDS_MAKING: ReadonlySet<PostType> = new Set(["video_sharing", "document_sharing"])

/** The line's "What to post", until a person writes something better. */
export function whatToPost(type: PostType, page: string | null): string {
  if (!page) return ""
  const about = `“${page.length > 220 ? `${page.slice(0, 219).trimEnd()}…` : page}”`
  switch (type) {
    case "blog_submission":
      return `Original short article based on ${about}`
    case "guest_article":
      return `Guest article based on ${about}`
    case "image_sharing":
      return `Image with a description, from ${about}`
    case "qa_submission":
      return `Answer a question, using ${about}`
    case "video_sharing":
      return `Video about ${about}`
    case "document_sharing":
      return `PDF or slides from ${about}`
    default:
      return `Short post about ${about}`
  }
}

/** Monday to Friday of the week, from today on. On a weekend: that day. */
function workDays(week: string, today: string): string[] {
  const from = today > week ? today : week
  const days: string[] = []
  for (let d = from; d <= addDays(week, 4); d = addDays(d, 1)) days.push(d)
  return days.length ? days : [from]
}

export function planWeek(input: {
  sites: PlanSite[]
  posts: PlanPost[]
  /** The newest first. */
  pages: SharePage[]
  /** The client's website, when there's no page to share. */
  website: string | null
  week: string
  today: string
  /** How many lines to add. */
  want: number
}): WeekPlan {
  const { posts, pages, week, today } = input
  const byId = new Map(input.sites.map((s) => [s.id, s]))
  const open = posts.filter((p) => p.status !== "skipped")
  const now = open.filter((p) => p.weekStart === week && p.status !== "gone")

  // Low relevance and "Avoid" are never planned by themselves; a person can still add such a line.
  const usable = input.sites.filter(
    (s) => s.status === "active" && s.verdict !== "avoid" && (s.topicFit === null || s.topicFit >= 3),
  )
  const last = new Map<string, string>()
  for (const p of open) {
    if (!p.siteId) continue
    const at = p.liveOn ?? p.weekStart
    if (at > (last.get(p.siteId) ?? "")) last.set(p.siteId, at)
  }
  // The longest since the last post first, and the most related of those.
  const order = [...usable].sort(
    (a, b) =>
      (last.get(a.id) ?? "").localeCompare(last.get(b.id) ?? "") ||
      (b.topicFit ?? 0) - (a.topicFit ?? 0) ||
      a.name.localeCompare(b.name),
  )
  const free = new Map<string, { slots: number; from: string | null }>()
  for (const s of order) {
    const fit = firstFit(s, week, open, null)
    const used = open.filter((p) => p.siteId === s.id && p.weekStart === week).length
    free.set(s.id, { slots: fit.ok ? Math.max(0, s.maxPerWeek - used) : 0, from: fit.from })
  }
  // Every site once before any site twice.
  const slots: PlanSite[] = []
  for (let round = 1; round <= 7; round++)
    for (const s of order) if ((free.get(s.id)?.slots ?? 0) >= round) slots.push(s)

  const onFree = slots.filter(isOnTopic).length
  const offFree = slots.length - onFree
  const offNow = now.filter((p) => !isOnTopic(p.siteId ? byId.get(p.siteId) : undefined)).length
  /** How many general sites may join when the week grows by `n` lines. */
  const offRoom = (n: number) =>
    Math.max(0, Math.floor((now.length + n) * (1 - ON_TOPIC_SHARE) + 1e-9) - offNow)
  const want = Math.max(0, Math.floor(input.want))
  let size = Math.min(want, slots.length)
  while (size > 0 && onFree < size - Math.min(offRoom(size), offFree)) size--

  const chosen: PlanSite[] = []
  let off = 0
  for (const s of slots) {
    if (chosen.length === size) break
    if (!isOnTopic(s)) {
      if (off >= offRoom(size)) continue
      off++
    }
    chosen.push(s)
  }

  // What was shared, where and when.
  const key = (p: { articleId: string | null; url?: string | null; targetUrl?: string | null }) =>
    liveLinkKey(p.url ?? p.targetUrl) ?? p.articleId ?? ""
  const shared = new Map<string, string>()
  const sharedOn = new Set<string>()
  const note = (k: string, site: string | null, at: string) => {
    if (!k) return
    if (at > (shared.get(k) ?? "")) shared.set(k, at)
    sharedOn.add(`${k} ${site ?? ""}`)
  }
  const keys = pages.map(key)
  const byArticle = new Map(pages.flatMap((p, i) => (p.articleId ? [[p.articleId, keys[i]] as const] : [])))
  for (const p of open) note((p.articleId && byArticle.get(p.articleId)) || key(p), p.siteId, p.weekStart)

  const typesNow = new Map<PostType, number>()
  const typesEver = new Map<PostType, number>()
  const bump = (m: Map<PostType, number>, t: PostType) => m.set(t, (m.get(t) ?? 0) + 1)
  for (const p of open) bump(p.weekStart === week ? typesNow : typesEver, p.type)

  const days = workDays(week, today)
  const lines = chosen.map((s, i): PlanLine => {
    const offered = s.postTypes.filter((t) => (WEEKLY_POST_TYPES as readonly PostType[]).includes(t))
    const type = [...(offered.length ? offered : (["blog_sharing"] as PostType[]))].sort(
      (a, b) =>
        Number(NEEDS_MAKING.has(a)) - Number(NEEDS_MAKING.has(b)) ||
        (typesNow.get(a) ?? 0) - (typesNow.get(b) ?? 0) ||
        (typesEver.get(a) ?? 0) - (typesEver.get(b) ?? 0),
    )[0]
    bump(typesNow, type)
    // Never shared first, then the one shared longest ago; a page this site already had goes last.
    const best = pages
      .map((page, at) => ({ page, at, k: keys[at] }))
      .sort(
        (a, b) =>
          Number(shared.get(a.k) === week) - Number(shared.get(b.k) === week) ||
          Number(sharedOn.has(`${a.k} ${s.id}`)) - Number(sharedOn.has(`${b.k} ${s.id}`)) ||
          (shared.get(a.k) ?? "").localeCompare(shared.get(b.k) ?? "") ||
          a.at - b.at,
      )[0]
    if (best) note(best.k, s.id, week)
    const day = days[Math.floor((i * days.length) / chosen.length)]
    const from = free.get(s.id)?.from
    return {
      siteId: s.id,
      siteName: s.name,
      onTopic: isOnTopic(s),
      type,
      title: whatToPost(type, best?.page.title ?? null),
      articleId: best?.page.articleId ?? null,
      targetUrl: best?.page.url ?? input.website,
      mediaId: type === "image_sharing" ? (best?.page.imageId ?? null) : null,
      dueOn: from && from > day ? from : day,
    }
  })

  return {
    lines: lines.sort((a, b) => a.dueOn.localeCompare(b.dueOn)),
    missing: want - lines.length,
    general: offFree - off,
    resting: usable.filter((s) => (free.get(s.id)?.slots ?? 0) === 0).length,
  }
}

/** A line's due date after it moves to another week: the same weekday. */
export const movedDue = (dueOn: string | null, from: string, to: string) =>
  dueOn && addDays(dueOn, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000))

/** Where "Move" puts an unfinished line: the next week, or this week when its own is long gone. */
export const nextWeekOf = (lineWeek: string, thisWeek: string) =>
  addDays(lineWeek, 7) > thisWeek ? addDays(lineWeek, 7) : thisWeek
