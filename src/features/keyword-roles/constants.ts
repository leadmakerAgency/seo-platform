/**
 * Words and tones for keyword roles and page types. Plain values (no "use client"), so server
 * pages and client components can both use them.
 */
import { ROLE_GROUP, type Confidence, type KeywordRole, type ResultKind, type RoleGroup, type SitePageType } from "@/lib/keyword-role/types"

export type Tone = "success" | "info" | "warning" | "neutral" | "danger"

export const ROLE_META: Record<KeywordRole, { label: string; short: string; help: string }> = {
  home: { label: "Home page", short: "Home", help: "The main service where the business is, or the brand: the home page should rank." },
  service: { label: "Service page", short: "Service", help: "Someone wants this service: its own service page should rank." },
  city: { label: "City page", short: "City", help: "The service in another city the client serves: that city's page should rank." },
  contact: { label: "Contact / About", short: "Contact", help: "People want this business's details: the Contact or About page." },
  faq: { label: "FAQ on a service page", short: "FAQ", help: "A question about the client's own service: answer it on that service page." },
  article: { label: "Blog article", short: "Article", help: "People want to learn: a blog article should rank and link to a service page." },
  mixed: { label: "Mixed", short: "Mixed", help: "Google shows business pages and articles: decide by hand, or let the page own it and an article support it." },
  off_topic: { label: "Not about the client", short: "Off topic", help: "Not about any of the client's services or topics." },
}

export const GROUP_META: Record<RoleGroup, { label: string; plural: string; tone: Tone }> = {
  page: { label: "Site page", plural: "Site page keywords", tone: "success" },
  article: { label: "Blog article", plural: "Article keywords", tone: "info" },
  mixed: { label: "Mixed", plural: "Mixed", tone: "warning" },
  off_topic: { label: "Not about the client", plural: "Not about the client", tone: "neutral" },
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: "Sure",
  medium: "Likely",
  low: "A guess",
}

/** "Service · Auto insurance", "Blog article", "Mixed". */
export function roleLabel(role: KeywordRole, page: string | null): string {
  const group = ROLE_GROUP[role]
  if (group === "page") {
    if (role === "home") return "Home page"
    if (role === "contact") return "Contact / About"
    if (role === "faq") return page ? `FAQ · ${page}` : "FAQ"
    return page ? `${ROLE_META[role].short} · ${page}` : ROLE_META[role].label
  }
  return ROLE_META[role].label
}

/** Google's top 10, squares: filled = clearly one side, outlined = leans that way. */
export const RESULT_META: Record<ResultKind, { label: string; plural: string; className: string }> = {
  business: { label: "Business page", plural: "business pages", className: "bg-success-dot" },
  directory: { label: "Listing site", plural: "listing sites", className: "border-2 border-success-dot bg-success-soft" },
  article: { label: "Article", plural: "articles", className: "bg-info-dot" },
  forum: { label: "Forum", plural: "forums", className: "border-2 border-info-dot bg-info-soft" },
  video: { label: "Video", plural: "videos", className: "border-2 border-info-dot bg-info-soft" },
  reference: { label: "Reference", plural: "reference pages", className: "border-2 border-info-dot bg-info-soft" },
  other: { label: "Other", plural: "other pages", className: "border-2 border-border bg-muted" },
}

export const PAGE_TYPE_LABEL: Record<SitePageType, string> = {
  home: "Home",
  service: "Service",
  city: "City",
  about: "About",
  contact: "Contact",
  faq: "FAQ",
  pricing: "Pricing",
  article: "Article",
  legal: "Legal",
  other: "Other",
}

/** Role filters on Rankings → Keywords. */
export const ROLE_FILTERS = ["pages", "articles", "mixed", "off_topic"] as const
export type RoleFilter = (typeof ROLE_FILTERS)[number]
export const ROLE_FILTER_GROUP: Record<RoleFilter, RoleGroup> = {
  pages: "page",
  articles: "article",
  mixed: "mixed",
  off_topic: "off_topic",
}

/** Warnings about a keyword's role (plan section 5). */
export const ROLE_ISSUES = ["wrong_page", "no_page", "no_article", "promote"] as const
export type RoleIssue = (typeof ROLE_ISSUES)[number]
export const ROLE_ISSUE: Record<RoleIssue, { label: string; help: string }> = {
  wrong_page: {
    label: "Wrong kind of page ranks",
    help: "Google ranks a different kind of page than this keyword needs. Point the ranking page to the right one with a link, or re-angle it.",
  },
  no_page: {
    label: "No page for it yet",
    help: "A site page keyword with no target page, and none of the client's pages ranks. Plan the page first.",
  },
  no_article: {
    label: "No article for it yet",
    help: "An article keyword with no article written or planned. Add it to the content plan.",
  },
  promote: {
    label: "Could be a page",
    help: "An article ranks, but Google now shows business pages. Consider turning it into a service page.",
  },
}
