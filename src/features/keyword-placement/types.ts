import type { MatchLevel } from "@/lib/keyword-match/match"
import type { PageText, Quote, ZoneCounts } from "@/lib/keyword-match/zones"

/** Shapes returned by the database functions of migration 0113. */

export type PageState = "new" | "ok" | "gone" | "moved" | "blocked" | "robots" | "js_only" | "not_html" | "error"

export type TargetHit = { level: MatchLevel; zones: ZoneCounts; early: boolean; exact: number; close: number }

export type Target = {
  kind: "page" | "article" | "planned"
  page_id: string | null
  article_id: string | null
  url: string | null
  title: string
  /** A page's state ("unread" before its first read), or an article's status. */
  state: string
  hit: TargetHit | null
}

export type KeywordPlacement = {
  id: string
  /** Live pages that have it, exact or close (published articles included). */
  pages: number
  exact_pages: number
  drafts: number
  /** On more than 80% of the pages: a brand or a menu word. */
  everywhere: boolean
  target: Target | null
  /** Live pages with it, exact, in the SEO title or main heading. */
  competing: { page_id: string; url: string; title: string }[]
  dropped_at: string | null
}

export type Placement = { pages: number; read: number; keywords: KeywordPlacement[] }

type PlaceHit = { level: MatchLevel; exact: number; close: number; zones: ZoneCounts; early: boolean; quotes: Quote[] }

export type KeywordPlaces = {
  pages: (PlaceHit & { id: string; url: string; path: string; kind: string; title: string | null; state: PageState; noindex: boolean; article_id: string | null; last_read_at: string | null })[]
  articles: (PlaceHit & { id: string; title: string; status: string; url: string | null })[]
}

export type SitePage = {
  id: string
  url: string
  path: string
  kind: "home" | "page" | "post" | "other"
  title: string | null
  h1: string | null
  words: number | null
  state: PageState
  http_status: number | null
  noindex: boolean
  cut: boolean
  via: "web" | "connector" | null
  sources: string[]
  last_read_at: string | null
  last_changed_at: string | null
  article_id: string | null
  wp_id: number | null
  hidden: boolean
  gone: boolean
  keywords: { id: string; level: MatchLevel; exact: number; close: number; strong: boolean }[]
  target_of: string[]
}

export type SiteScan = {
  settings: {
    enabled: boolean
    page_limit: number
    skip_patterns: string[]
    extra_sitemaps: string[]
    next_scan_at: string | null
    last_scan_at: string | null
    left_out: number
    problem: "blocked" | "js_only" | "unreachable" | "robots" | "no_pages" | null
    rematching: boolean
  } | null
  run: { id: string; state: "queued" | "reading" | "done" | "failed"; trigger: string; found: number; read: number; changed: number; failed: number; error: string | null; created_at: string; finished_at: string | null } | null
  pages: SitePage[]
}

export type SitePageDetail = {
  id: string
  meta: string | null
  canonical: string | null
  zones: PageText | null
  hits: (PlaceHit & { keyword_id: string; phrase: string })[]
}

/** Rankings → On the site filters (?show=). Here, not in the "use client" view: the server page reads them. */
export const PAGE_FILTERS = ["all", "with", "without", "targets", "posts", "problems", "hidden"] as const
export type PageFilter = (typeof PAGE_FILTERS)[number]

export type PlacementSummary = { keywords: number; on_site: number; no_target: number; read: number }
