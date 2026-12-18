/**
 * Keyword roles: which kind of page a keyword belongs on (docs/plans/keyword-roles/00-plan.md).
 * Plain values only, so client components can import them.
 */

export const KEYWORD_ROLES = ["home", "service", "city", "contact", "faq", "article", "mixed", "off_topic"] as const
export type KeywordRole = (typeof KEYWORD_ROLES)[number]

/** The two kinds of keyword the team plans for, plus the two that need a person. */
export type RoleGroup = "page" | "article" | "mixed" | "off_topic"

export const ROLE_GROUP: Record<KeywordRole, RoleGroup> = {
  home: "page",
  service: "page",
  city: "page",
  contact: "page",
  faq: "page",
  article: "article",
  mixed: "mixed",
  off_topic: "off_topic",
}

export const CONFIDENCES = ["high", "medium", "low"] as const
export type Confidence = (typeof CONFIDENCES)[number]

/** What one of Google's top 10 results is. */
export const RESULT_KINDS = ["business", "article", "directory", "forum", "video", "reference", "other"] as const
export type ResultKind = (typeof RESULT_KINDS)[number]

/** One organic result as the weekly check keeps it. */
export type SerpResult = {
  rank: number
  url: string
  domain: string | null
  title: string | null
  breadcrumb: string | null
}

/** Google's results page for a keyword, as far as the role needs it. */
export type SerpShape = {
  /** Where the map pack sits among everything on the page (1 = first block), or null. */
  localPackAt: number | null
  peopleAlsoAsk: boolean
  featuredSnippet: boolean
  top: SerpResult[]
}

/** A service or a city the client sells or serves (the "Services and cities" card). */
export type ClientTerm = {
  name: string
  synonyms: string[]
  isMain?: boolean
  pageId?: string | null
}

export type ClientTerms = {
  /** Business name, domain name and the Rankings brand terms. */
  brand: string[]
  services: ClientTerm[]
  cities: ClientTerm[]
  /** Rankings "topic terms" and the business category: words that make a keyword on topic. */
  topics: string[]
  /** The client's own domain, to spot their result in the top 10. */
  domain: string | null
  lang?: string
}

export const SITE_PAGE_TYPES = [
  "home",
  "service",
  "city",
  "about",
  "contact",
  "faq",
  "pricing",
  "article",
  "legal",
  "other",
] as const
export type SitePageType = (typeof SITE_PAGE_TYPES)[number]

/** Which page types a role's keyword should land on. */
export const ROLE_PAGE_TYPES: Record<KeywordRole, SitePageType[]> = {
  home: ["home"],
  service: ["service", "pricing"],
  city: ["city"],
  contact: ["contact", "about", "home"],
  faq: ["faq", "service"],
  article: ["article"],
  mixed: [],
  off_topic: [],
}

/** Everything the decision used, stored with the keyword so the panel can show it. */
export type RoleEvidence = {
  v: 1
  serp: {
    localPackAt: number | null
    counts: Record<ResultKind, number>
    total: number
    peopleAlsoAsk: boolean
    featuredSnippet: boolean
    /** The top 10 with their labels, for the strip and the list. */
    top: (SerpResult & { kind: ResultKind; own: boolean })[]
    checkedAt?: string | null
  } | null
  wording: { article: string[]; page: string[]; contact: string[]; question: boolean; nearMe: boolean }
  brand: boolean
  service: string | null
  city: string | null
  homeCity: boolean
  onTopic: boolean
  dfsIntent: string | null
  /** Which signal decided: "brand", "serp", "wording", "dfs", "client", "none". */
  decidedBy: "brand" | "serp" | "wording" | "dfs" | "client" | "topic" | "none"
  /** Mixed only: which side leans. */
  lean: "page" | "article" | null
  /** Mixed only: Claude's one-sentence advice, when it ran. */
  advice?: string
}

export type RoleDecision = {
  role: KeywordRole
  group: RoleGroup
  confidence: Confidence
  /** The service, city or "Main service" a page role points at; the supported service for articles. */
  page: string | null
  reason: string
  evidence: RoleEvidence
}
