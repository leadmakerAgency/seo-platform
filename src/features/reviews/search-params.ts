import {
  FEEDBACK_FILTERS,
  PAGE_SIZE,
  REQUEST_FILTERS,
  REVIEW_FILTERS,
  TABS,
  type FeedbackFilter,
  type RequestFilter,
  type ReviewFilter,
  type ReviewsTab,
} from "./constants"

/** The Reviews page state, all in the URL (?tab, ?show, ?status, ?limit). */
export type ReviewsParams = {
  tab: ReviewsTab
  show: ReviewFilter
  status: RequestFilter
  feedback: FeedbackFilter
  limit: number
}

type Search = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const pick = <T extends string>(list: readonly T[], v: string | undefined, fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback

export function parseReviewsParams(search: Search): ReviewsParams {
  const tab = pick(TABS, one(search.tab), "reviews")
  const limit = Number(one(search.limit))
  return {
    tab,
    show: pick(REVIEW_FILTERS, tab === "reviews" ? one(search.show) : undefined, "all"),
    status: pick(REQUEST_FILTERS, one(search.status), "all"),
    feedback: pick(FEEDBACK_FILTERS, tab === "feedback" ? one(search.show) : undefined, "open"),
    limit: Number.isInteger(limit) && limit > PAGE_SIZE ? Math.min(limit, 500) : PAGE_SIZE,
  }
}

/** A link to the page with some values changed (defaults are left out of the URL). */
export function reviewsHref(
  base: string,
  p: ReviewsParams,
  change: Partial<{ tab: ReviewsTab; show: string; status: string; limit: number }>,
): string {
  const tab = change.tab ?? p.tab
  const q = new URLSearchParams()
  if (tab !== "reviews") q.set("tab", tab)
  const tabChanged = change.tab !== undefined && change.tab !== p.tab
  if (tab === "reviews") {
    const show = change.show ?? (tabChanged ? "all" : p.show)
    if (show !== "all") q.set("show", show)
  }
  if (tab === "feedback") {
    const show = change.show ?? (tabChanged ? "open" : p.feedback)
    if (show !== "open") q.set("show", show)
  }
  if (tab === "requests") {
    const status = change.status ?? (tabChanged ? "all" : p.status)
    if (status !== "all") q.set("status", status)
  }
  const limit = change.limit ?? (tabChanged || change.show || change.status ? PAGE_SIZE : p.limit)
  if (limit > PAGE_SIZE) q.set("limit", String(limit))
  const s = q.toString()
  return s ? `${base}?${s}` : base
}
