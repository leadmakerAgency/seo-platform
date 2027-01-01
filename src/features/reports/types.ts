/**
 * The monthly report snapshot (client_reports.data), frozen when the report is made
 * (docs/plans/monthly-report/03-gather.md). Every section carries a state; `note` is for the team
 * only and never shown to the client. Strings from outside (search terms, page URLs, site names)
 * are rendered only as text and fenced in prompts.
 */

export const REPORT_DATA_VERSION = 1

export type SectionState = "ok" | "no_data" | "not_connected" | "not_tracked" | "failed"
export type SectionBase = { state: SectionState; note?: string | null }

export const SECTION_KEYS = [
  "summary",
  "rankings",
  "gbp",
  "ai",
  "traffic",
  "backlinks",
  "content",
  "social",
  "reviews",
  "work",
  "next",
] as const
export type SectionKey = (typeof SECTION_KEYS)[number]

export const SECTION_TITLES: Record<SectionKey, string> = {
  summary: "Summary",
  rankings: "Website rankings",
  gbp: "Google Business Profile",
  ai: "AI answers",
  traffic: "Traffic and leads",
  backlinks: "Backlinks",
  content: "Content",
  social: "Social and Google posts",
  reviews: "Reviews",
  work: "Work completed",
  next: "Next month",
}

export type RankEngine = "google" | "bing" | "google_maps"

export type Bands = { top3: number; top10: number; top20: number; top50: number; top100: number; notRanked: number }

export type CheckSummary = {
  checkedAt: string
  keywords: number
  bands: Bands
  avgPosition: number | null
  inLocalPack: number
  inAiOverview: number
}

export type RankKeywordRow = {
  keyword: string
  googleStart: number | null
  googleEnd: number | null
  bing: number | null
  maps: number | null
  /** Searches a month (local Google Ads, else national). */
  volume: number | null
  /** Where the keyword belongs: the client sees "Your service pages" and "Your articles" (absent in older reports). */
  kind?: "page" | "article" | null
}

/** One search location's rankings for the month. */
export type RankingsBlock = SectionBase & {
  tracked: number
  engines: Partial<Record<RankEngine, { start: CheckSummary | null; end: CheckSummary | null }>>
  keywords: RankKeywordRow[]
}

/** Another search location of the client (docs/plans/rankings-countries/07-overview-report.md). */
export type RankingsMarketBlock = RankingsBlock & { place: string }

/** The home location's rankings, plus one block per other location (none in older reports). */
export type RankingsSection = RankingsBlock & {
  /** The home location's name; set only when the client has other locations. */
  place?: string
  markets?: RankingsMarketBlock[]
}

export type GbpTotals = {
  viewsSearch: number
  viewsMaps: number
  calls: number
  websiteClicks: number
  directions: number
  conversations: number
  bookings: number
}

export type GbpSection = SectionBase & {
  profile: string | null
  current: GbpTotals | null
  previous: GbpTotals | null
  /** Calls and views per week (weeks start Monday). */
  weekly: { week: string; calls: number; views: number }[]
  searchTerms: { term: string; impressions: number | null }[]
  posts: number
  /** Keywords in the Google map pack at the end of the month (positions 1–3). */
  mapPack: { keyword: string; position: number }[]
}

export type AiSection = SectionBase & {
  answers: number
  visibility: number | null
  prevVisibility: number | null
  position: number | null
  byModel: { model: string; label: string; visibility: number | null; prev: number | null }[]
  questions: { text: string; answers: number; visibility: number | null }[]
  sources: { domain: string; citedPct: number | null; isOwn: boolean }[]
  fixes: { title: string; doneOn: string }[]
}

export type GscTotals = { clicks: number; impressions: number; ctr: number | null; position: number | null }

export type TrafficSection = SectionBase & {
  site: string | null
  current: GscTotals | null
  previous: GscTotals | null
  weekly: { week: string; clicks: number; impressions: number }[]
  pages: { url: string; clicks: number; impressions: number }[]
  queries: { query: string; clicks: number; impressions: number; position: number | null }[]
  /** Website visits and form leads need Google Analytics (later). */
  analytics: "not_tracked"
}

export type BacklinksSection = SectionBase & {
  live: number
  target: number | null
  submitted: number
  totalLive: number
  /** One-time links only. */
  rows: { site: string; kind: string | null; status: string; date: string | null; url: string | null }[]
  /**
   * The weekly posts (plan 13, Phase 10); absent in older reports and when there were none. With it,
   * `live` and `totalLive` count both kinds, like the month's target does.
   */
  weekly?: {
    live: number
    oneTime: number
    byType: { label: string; count: number }[]
    /** The best new ones: on topic and followed first. */
    best: { site: string; type: string; kind: string | null; date: string; url: string }[]
  }
}

export type ContentSection = SectionBase & {
  articles: {
    title: string
    url: string | null
    publishedOn: string | null
    keyword: string | null
    position: number | null
    clicks: number | null
  }[]
}

export type SocialSection = SectionBase & {
  channels: { platform: string; label: string; posts: number }[]
  reach: "not_tracked"
}

export type ReviewsSection = SectionBase & {
  newReviews: number
  newAverage: number | null
  ratingStart: number | null
  ratingEnd: number | null
  total: number
  replied: number
  requestsSent: number
  requestsOpened: number
  requestsRated: number
  googleClicks: number
  feedback: number
  feedbackHandled: number
}

export type WorkSection = SectionBase & {
  progress: { kind: string; label: string; target: number; done: number }[]
  items: { date: string; area: string; work: string }[]
}

export type NextSection = SectionBase & {
  month: string
  targets: { label: string; target: number }[]
}

export type ReportData = {
  version: typeof REPORT_DATA_VERSION
  month: string
  madeAt: string
  client: {
    name: string
    city: string | null
    region: string | null
    website: string | null
    monthNumber: number
    manager: { name: string; email: string } | null
  }
  rankings: RankingsSection
  gbp: GbpSection
  ai: AiSection
  traffic: TrafficSection
  backlinks: BacklinksSection
  content: ContentSection
  social: SocialSection
  reviews: ReviewsSection
  work: WorkSection
  next: NextSection
}

export type ReportNarrative = {
  summary: string
  went_well: string[]
  watching: string[]
  next_month: { area: string; text: string }[]
}

export const EMPTY_NARRATIVE: ReportNarrative = { summary: "", went_well: [], watching: [], next_month: [] }

export type ReportStatus = "generating" | "draft" | "approved" | "sending" | "sent" | "failed"
