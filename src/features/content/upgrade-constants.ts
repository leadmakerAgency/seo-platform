import type { Tone } from "@/components/common/status"

/**
 * Names and labels the content upgrade's screens share (safe to import from client components).
 */

export const IDEA_KINDS = ["article", "gbp_post", "social_post"] as const
export type IdeaKind = (typeof IDEA_KINDS)[number]
export const IDEA_KIND_LABEL: Record<IdeaKind, string> = {
  article: "Article",
  gbp_post: "Google post",
  social_post: "Social post",
}

export const SNIPPET_KINDS = ["caption", "hashtags", "signoff", "link", "outline"] as const
export type SnippetKind = (typeof SNIPPET_KINDS)[number]
export const SNIPPET_KIND_LABEL: Record<SnippetKind, string> = {
  caption: "Post text",
  hashtags: "Hashtag group",
  signoff: "Sign-off",
  link: "Link",
  outline: "Article outline",
}

export type Approval = "none" | "pending" | "approved" | "changes_requested"
export const APPROVAL_META: Record<Exclude<Approval, "none">, { label: string; tone: Tone }> = {
  pending: { label: "Waiting on client", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  changes_requested: { label: "Changes asked", tone: "danger" },
}

export const APPROVAL_MODE_LABEL = {
  off: "Off",
  optional: "When we ask",
  required: "Always",
} as const

/** Google Business Profile post kinds. */
export const GBP_TOPICS = [
  { value: "STANDARD", label: "Update" },
  { value: "OFFER", label: "Offer" },
  { value: "EVENT", label: "Event" },
] as const

/** Platforms that take a first comment under the post. */
export const FIRST_COMMENT_PLATFORMS: ReadonlySet<string> = new Set(["instagram", "facebook", "linkedin", "youtube", "threads"])

/** Label colours: the chart series tokens, by slot (never a status colour). */
export const LABEL_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const
export const labelDotStyle = (slot: number) => ({ backgroundColor: `var(--series-${Math.min(8, Math.max(1, slot))})` })
