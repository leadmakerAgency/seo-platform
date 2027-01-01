import type { Tone } from "@/components/common/status"
import type { Database } from "@/lib/supabase/database.types"
import { FILTER_LABELS, type FilterReason } from "../constants"

/**
 * One-time and Weekly links: labels and lists (docs/plans/backlinks/13-one-time-and-weekly-links.md).
 * Pure.
 */

type Enums = Database["public"]["Enums"]
export type PostType = Enums["backlink_post_type"]
export type PostSiteStatus = Enums["post_site_status"]
export type PostStatus = Enums["backlink_post_status"]

/** The VA guide, also as a printed page. */
export const GUIDE_HREF = "/weekly-links/guide"

/** The two tabs under each search (?links=…). One-time is the default, so old links keep working. */
export const LINK_KINDS = ["onetime", "weekly"] as const
export type LinksKind = (typeof LINK_KINDS)[number]
export const isLinksKind = (v: unknown): v is LinksKind =>
  typeof v === "string" && (LINK_KINDS as readonly string[]).includes(v)

export const LINKS_META: Record<LinksKind, { label: string; caption: string }> = {
  onetime: { label: "One-time", caption: "Get listed once and stay there" },
  weekly: { label: "Weekly", caption: "Post something new there again and again" },
}

/** Same ids as `Mode` (components/mode-tabs), kept here so pure code doesn't import a component. */
export type SearchMode = "standard" | "ai" | "manual"

export const FOUND_IN_LABELS: Record<SearchMode, string> = {
  standard: "Standard",
  ai: "AI",
  manual: "Manual",
}

/** Names of the client's own weekly sheet first, then the rest. */
export const POST_TYPE_LABELS: Record<PostType, string> = {
  blog_submission: "Blog Submission",
  blog_sharing: "Blog Sharing",
  image_sharing: "Image Sharing",
  profile_creation: "Profile Creation",
  qa_submission: "Q&A Submission",
  community_post: "Community post",
  video_sharing: "Video sharing",
  document_sharing: "Document sharing",
  guest_article: "Guest article",
  other: "Other",
}

/** What can be posted every week. A profile is made once, so it isn't one of them. */
export const WEEKLY_POST_TYPES = (Object.keys(POST_TYPE_LABELS) as PostType[]).filter(
  (t) => t !== "profile_creation",
)

/** Weekly sites added from the catalog in one go. */
export const MAX_WEEKLY_PICK = 30

/** Each search's own top list holds at most this many weekly sites. */
export const WEEKLY_CAP = 30

/** The lists on a Weekly tab (?tab=…). */
export const WEEKLY_LISTS = ["review", "more", "approved", "paused", "rejected", "hidden"] as const
export type WeeklyList = (typeof WEEKLY_LISTS)[number]
export const isWeeklyList = (v: unknown): v is WeeklyList =>
  typeof v === "string" && (WEEKLY_LISTS as readonly string[]).includes(v)

export const WEEKLY_LIST_LABELS: Record<WeeklyList, string> = {
  review: `Up to ${WEEKLY_CAP} to review`,
  more: "More",
  approved: "Approved",
  paused: "Paused",
  rejected: "Rejected",
  hidden: "Hidden",
}

export type WeeklyListInput = {
  status: PostSiteStatus
  foundIn: string[]
  rankStandard: number | null
  rankAi: number | null
}

/**
 * Which list of a search's Weekly tab a site shows in; null when that search has nothing to do
 * with it. Manual Search is where the posting happens, so it holds every approved site.
 */
export function weeklyListOf(s: WeeklyListInput, mode: SearchMode): WeeklyList | null {
  const found = s.foundIn.includes(mode)
  if (mode === "manual") {
    if (s.status === "active") return "approved"
    if (s.status === "paused") return "paused"
    if (!found) return null
    if (s.status === "rejected") return "rejected"
    if (s.status === "hidden") return "hidden"
    // Found by a search as well: it's decided there, not here.
    return s.foundIn.length === 1 ? "more" : null
  }
  if (!found) return null
  if (s.status === "active" || s.status === "paused") return "approved"
  if (s.status === "rejected") return "rejected"
  if (s.status === "hidden") return "hidden"
  return (mode === "standard" ? s.rankStandard : s.rankAi) !== null ? "review" : "more"
}

/** The lists a search's Weekly tab offers. */
export const listsOf = (mode: SearchMode): WeeklyList[] =>
  mode === "manual"
    ? ["approved", "paused", "more", "rejected", "hidden"]
    : ["review", "more", "approved", "rejected", "hidden"]

/** Why a weekly site is hidden (the shared reasons, with this side's wording for "moved"). */
export const weeklyFilterLabel = (reason: string) =>
  reason === "moved"
    ? "Moved to One-time"
    : reason === "general_site"
      ? "A whole site, not a topic place inside it"
      : (FILTER_LABELS[reason as FilterReason] ?? reason)

export const VERDICT_META: Record<string, { label: string; tone: Tone }> = {
  post_here: { label: "Post here", tone: "success" },
  ok: { label: "OK", tone: "neutral" },
  avoid: { label: "Avoid", tone: "danger" },
}

export const POST_STATUS_META: Record<PostStatus, { label: string; tone: Tone }> = {
  planned: { label: "Planned", tone: "neutral" },
  doing: { label: "Doing", tone: "info" },
  live: { label: "Live", tone: "success" },
  gone: { label: "Gone", tone: "danger" },
  skipped: { label: "Skipped", tone: "neutral" },
}

/** The tabs of Manual Search → Weekly (?tab=…), where the posting happens. */
export const WORK_TABS = ["week", "sites", "catalog", "add"] as const
export type WorkTab = (typeof WORK_TABS)[number]
export const WORK_TAB_LABELS: Record<WorkTab, string> = {
  week: "This week",
  sites: "My sites",
  catalog: "Add from catalog",
  add: "Add by hand",
}

/** How well a site's subject fits the client (1–5 from the review). */
export function relevanceBand(fit: number | null): { label: string; tone: Tone } | null {
  if (fit === null) return null
  if (fit >= 4) return { label: "High", tone: "success" }
  if (fit === 3) return { label: "Medium", tone: "brand" }
  return { label: "Low", tone: "warning" }
}
