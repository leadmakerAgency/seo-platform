import { z } from "zod"

import { WHAT_TO_DO, type WhatToDo } from "../constants"
import { WEEKLY_POST_TYPES, type PostType } from "../links/constants"

/**
 * What each Haiku step must answer (structured outputs). Limits on list lengths are applied in code
 * after parsing, so the schemas stay simple for structured outputs.
 */

export const VERTICALS = [
  "restaurant",
  "healthcare",
  "legal",
  "home_services",
  "real_estate",
  "automotive",
  "saas",
  "agency",
  "ecommerce",
  "publisher",
  "professional_services",
  "other",
] as const

export const DossierSchema = z.object({
  summary: z.string(),
  business_type: z.enum(["brick_and_mortar", "service_area", "hybrid", "online"]),
  vertical: z.enum(VERTICALS),
  services: z.array(z.string()),
  differentiators: z.array(z.string()),
  brand_names: z.array(z.string()),
  ideal_buyer: z.object({ who: z.string(), triggers: z.string(), researches_on: z.array(z.string()) }),
  facts: z.array(z.object({ text: z.string(), quote: z.string(), source_url: z.string() })),
  doubts: z.array(z.string()),
  /** How the buyers say it themselves; the searches use these words. Older saved dossiers have none. */
  buyer_words: z.array(z.string()),
})
export type Dossier = Omit<z.infer<typeof DossierSchema>, "buyer_words"> & { buyer_words?: string[] }

export const RESULT_KINDS = [
  "direct_competitor",
  "best_of_list",
  "directory",
  "review_site",
  "marketplace",
  "publisher",
  "association",
  "forum",
  "government",
  "client",
  "other",
] as const

export const RankingSchema = z.object({
  queries: z.array(
    z.object({ q: z.string(), intent: z.enum(["commercial", "transactional", "informational"]), why: z.string() }),
  ),
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      query: z.string(),
      kind: z.enum(RESULT_KINDS),
      can_get_listed: z.boolean(),
    }),
  ),
})
export type Ranking = z.infer<typeof RankingSchema>

export const CompetitorsSchema = z.object({
  competitors: z.array(z.object({ domain: z.string(), name: z.string(), why: z.string() })),
})
export type Competitors = z.infer<typeof CompetitorsSchema>

export const ACTIONS = [
  "submit",
  "claim",
  "join",
  "request_review",
  "pitch",
  "sponsor",
  "get_featured",
  "ask_for_link",
  "contribute",
  "other",
] as const

export const CandidatesSchema = z.object({
  items: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      why: z.string(),
      quote: z.string(),
      query: z.string(),
      action: z.enum(ACTIONS),
    }),
  ),
})
export type Candidates = z.infer<typeof CandidatesSchema>

export const PAGE_KINDS = [
  "best_of_list",
  "directory",
  "review_site",
  "marketplace",
  "publisher",
  "association",
  "forum",
  "podcast",
  "resource_page",
  "partner_page",
  "event_or_sponsorship",
  "business_site",
  "government",
  "other",
] as const

/** How a competitor got a link on a page (plan 11 §2.5). */
export const LINK_KINDS = [
  "directory_listing",
  "best_of_list",
  "editorial_mention",
  "guest_article",
  "resource_page",
  "event_or_sponsorship",
  "press_release",
  "partner_or_vendor",
  "client_credit",
  "forum_or_comment",
  "paid_or_sponsored",
  "link_network",
  "other",
] as const
export type LinkKind = (typeof LINK_KINDS)[number]

/** Can the client get the same link? */
export const REPLICABILITY = ["easy", "possible", "hard", "no"] as const
export type Replicability = (typeof REPLICABILITY)[number]

export const PageReadSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      page_kind: z.enum(PAGE_KINDS),
      lists_businesses: z.boolean(),
      action: z.string(),
      submit_url: z.string().nullable(),
      contact_url: z.string().nullable(),
      updated: z.string().nullable(),
      quote: z.string(),
      authority: z.number().int().min(1).max(5),
      red_flags: z.array(z.string()),
      /** Only for pages where a competitor has a link (null otherwise). */
      link_kind: z.enum(LINK_KINDS).nullable(),
      replicability: z.enum(REPLICABILITY).nullable(),
      how_to_get: z.string().nullable(),
    }),
  ),
})
export type PageRead = z.infer<typeof PageReadSchema>

/** What competitors do for links, in a few lines (competitor backlinks, plan 11 §2.5). */
export const InsightsSchema = z.object({
  insights: z.array(
    z.object({
      title: z.string(),
      detail: z.string(),
      kind: z.enum(["pattern", "quick_win", "ask_clients", "watch_out"]),
    }),
  ),
})
export type Insights = z.infer<typeof InsightsSchema>

export const VERDICTS = [
  "keep",
  "competitor",
  "irrelevant",
  "paid_link_seller",
  "spam",
  "not_a_link_opportunity",
  "already_have",
] as const

const score = z.number().int().min(1).max(5)

export const JudgementSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      /** The one setup item it's about (T1, A2, P1, B), or null: then it can't be suggested. */
      match: z.string().nullable(),
      relevant: score,
      country_fit: score,
      real: score,
      reachable: score,
      worth_it: score,
      notes: z.string(),
      verdict: z.enum(VERDICTS),
      links: z.enum(["onetime", "weekly", "both"]),
      what_to_do: z.enum(WHAT_TO_DO as [WhatToDo, ...WhatToDo[]]).nullable(),
      /** A "best of" page nobody stands behind: affiliate lists, no authors, no way it was judged. */
      thin_list: z.boolean(),
      name: z.string(),
      action: z.string(),
      effort: z.enum(["minutes", "hours", "days", "unknown"]),
      cost_type: z.enum(["free", "paid_optional", "paid_only", "unknown"]),
      reason: z.string(),
    }),
  ),
})
export type Judgement = z.infer<typeof JudgementSchema>

export const PicksSchema = z.object({
  picks: z.array(z.object({ id: z.string(), pick_rank: z.number().int().min(1).max(30), reason: z.string() })),
})
export type Picks = z.infer<typeof PicksSchema>

// ---------------------------------------------------------------------------
// Weekly places (plan 13, Phase 4)
// ---------------------------------------------------------------------------

const postType = z.enum(WEEKLY_POST_TYPES as [PostType, ...PostType[]])

export const WeeklyCandidatesSchema = z.object({
  items: z.array(
    z.object({
      url: z.string(),
      name: z.string(),
      why: z.string(),
      quote: z.string(),
      query: z.string(),
      /** The search result that names this place, when the place itself wasn't a result. */
      found_on: z.string().nullable(),
    }),
  ),
})
export type WeeklyCandidates = z.infer<typeof WeeklyCandidatesSchema>

/** The tests of plan 13, 4.5, for one weekly place. */
export const PostingSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      match: z.string().nullable(),
      fit: score,
      country_fit: score,
      verdict: z.enum(["keep", "competitor", "irrelevant", "paid_link_seller", "spam", "not_a_link_opportunity"]),
      rules: z.enum(["allowed", "limited", "not_allowed", "unknown"]),
      /** Copied from the rules or the page; "" when unknown. */
      rules_quote: z.string(),
      rules_note: z.string(),
      alive: z.enum(["yes", "no", "unknown"]),
      last_post: z.string().nullable(),
      post_types: z.array(postType),
      post_verdict: z.enum(["post_here", "ok", "avoid"]),
      doable: z.number().int().min(1).max(3),
      name: z.string(),
      reason: z.string(),
    }),
  ),
})
export type PostingAnswer = z.infer<typeof PostingSchema>["items"][number]
