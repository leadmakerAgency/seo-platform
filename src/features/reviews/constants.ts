import type { Tone } from "@/components/common/status"

/** Reviews page tabs and filters (docs/plans/reviews/03-ui.md). Kept in the URL. */

export const TABS = ["reviews", "requests", "feedback", "settings"] as const
export type ReviewsTab = (typeof TABS)[number]
export const TAB_LABEL: Record<ReviewsTab, string> = {
  reviews: "Reviews",
  requests: "Requests",
  feedback: "Private feedback",
  settings: "Settings",
}

/** Reviews tab: `?show=` */
export const REVIEW_FILTERS = ["all", "unreplied", "low", "month"] as const
export type ReviewFilter = (typeof REVIEW_FILTERS)[number]

/** Requests tab: `?status=` */
export const REQUEST_FILTERS = ["all", "opened", "rated", "google", "failed"] as const
export type RequestFilter = (typeof REQUEST_FILTERS)[number]

/** Feedback tab: `?show=` */
export const FEEDBACK_FILTERS = ["open", "handled", "all"] as const
export type FeedbackFilter = (typeof FEEDBACK_FILTERS)[number]

export const PAGE_SIZE = 50

/** Why a customer wasn't added (create_review_requests). */
export const SKIP_REASON: Record<string, string> = {
  no_name: "no name",
  bad_email: "the email isn't valid",
  bad_phone: "the phone number isn't valid",
  no_contact: "no email or phone for the chosen way to send",
  stopped: "asked not to be contacted",
  recent: "already asked in the last 90 days",
  limit: "300 requests a day for this client",
  duplicate: "the same person twice in this list",
}

export type RequestStage =
  | "queued"
  | "sent"
  | "opened"
  | "rated"
  | "google"
  | "feedback"
  | "failed"
  | "cancelled"
  | "stopped"

export const STAGE_META: Record<RequestStage, { label: string; tone: Tone }> = {
  queued: { label: "Waiting to send", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  opened: { label: "Opened", tone: "brand" },
  rated: { label: "Rated", tone: "brand" },
  google: { label: "Went to review", tone: "success" },
  feedback: { label: "Private feedback", tone: "warning" },
  failed: { label: "Not sent", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  stopped: { label: "Asked to stop", tone: "neutral" },
}

/** Where a request has got to, most advanced first. */
export function requestStage(r: {
  status: string
  openedAt: string | null
  rating: number | null
  googleClickedAt: string | null
  facebookClickedAt: string | null
  feedbackAt: string | null
  stoppedAt: string | null
}): RequestStage {
  if (r.status === "cancelled") return "cancelled"
  if (r.status === "failed") return "failed"
  if (r.googleClickedAt || r.facebookClickedAt) return "google"
  if (r.feedbackAt) return "feedback"
  if (r.stoppedAt) return "stopped"
  if (r.rating) return "rated"
  if (r.openedAt) return "opened"
  if (r.status === "queued") return "queued"
  return "sent"
}

export const PLATFORM_LABEL: Record<string, string> = {
  googlebusiness: "Google",
  facebook: "Facebook",
}

/**
 * What the review card says about a reply, true for each platform: Google replaces its one reply
 * and can delete it; a Facebook reply is edited in place and no app can delete it (reply.ts).
 */
export function replyRules(platform: string, hasReply: boolean) {
  const facebook = platform === "facebook"
  const where = PLATFORM_LABEL[platform] ?? "the platform"
  return {
    canRemove: !facebook,
    /** Shown instead of the Remove button. */
    removeHint: facebook ? "To remove it, delete it on Facebook." : null,
    confirmTitle: !hasReply
      ? `Post this reply on ${where}?`
      : facebook
        ? "Update the public reply?"
        : "Replace the public reply?",
    /** After "It appears publicly under …'s review, as the business." */
    confirmNote: facebook
      ? hasReply
        ? "The current comment is edited. No second one is added."
        : "You can edit it here later, but it can only be deleted on Facebook."
      : hasReply
        ? "The current reply is replaced."
        : null,
    confirmButton: !hasReply ? "Post reply" : facebook ? "Update reply" : "Replace reply",
  }
}

/** Placeholders the message templates understand. */
export const TEMPLATE_HELP = "{first_name}, {business} and {link} (required)"
