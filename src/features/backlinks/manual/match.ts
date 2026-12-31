import {
  costsMoney,
  type CatalogCategory,
  type CatalogKind,
  type CatalogPricing,
  type LinkKind,
} from "./constants"
import type { PostType } from "../links/constants"
import type { BriefSnapshot, SiteType } from "../brief"

/**
 * Which catalog sites suit a client (docs/plans/backlinks/09-manual-search.md §3). Pure, run at
 * read time against the strategy brief, the brief's places (their countries) and the business
 * profile, so suggestions follow the brief when it changes.
 */

export type CatalogSite = {
  id: string
  directoryId: string
  kind: CatalogKind
  category: CatalogCategory
  name: string
  host: string
  homeUrl: string | null
  submitUrl: string | null
  countries: string[]
  reach: string[]
  buyer: string[]
  offering: string[]
  industries: string[]
  pricing: CatalogPricing
  priceNote: string | null
  typicalLink: LinkKind
  priority: number
  benefits: string[]
  needs: string[]
  howTo: string | null
  warnings: string | null
  notes: string | null
  /** Which tab it belongs to: posted on once, again and again, or both. */
  cadence: Cadence
  postTypes: PostType[]
  rulesNote: string | null
  rulesUrl: string | null
  verifiedAt: string | null
  verifiedBy: string | null
  problemNote: string | null
  authority: number | null
  authorityStatus: string | null
  spam: number | null
  sort: number
}

export type Cadence = "one_time" | "weekly" | "both"

export type MatchContext = {
  /** ISO codes: the countries of the setup's places (never the client's own country). */
  countries: string[]
  /** From the brief; empty when there's no brief (then they don't filter). */
  reach: string[]
  buyer: string[]
  offering: string[]
  /** Lower-case text: industry, categories, services and topics. */
  words: string
  /** Topics of the brief, core first: what a weekly site can match by name. */
  topics: { core: string[]; adjacent: string[] }
  /** The brief's words to leave out. */
  exclude: string[]
  /** The brief's kinds of site; empty means every kind. */
  siteTypes: SiteType[]
  hasStreet: boolean
  serviceArea: boolean
}

export type Match = {
  site: CatalogSite
  /** Fits every hard filter (country, reach, buyer, offering, industry). */
  fits: boolean
  /** Fits and worth doing first: shown under Suggested. */
  suggested: boolean
  score: number
  reasons: string[]
  warnings: string[]
  /** Why it doesn't fit (only when !fits). */
  misfit: string | null
}

/** What the matching reads from the setup and the profile, the same for both tabs. */
export function matchContext(input: {
  brief: BriefSnapshot | null
  countries: string[]
  industry: string | null
  profile: {
    primary_category: string | null
    other_categories: string[] | null
    services: string[] | null
    street: string | null
    service_area_business: boolean | null
  } | null
}): MatchContext {
  const { brief: b, profile: p } = input
  return {
    countries: [...new Set(input.countries.map((c) => c.toUpperCase()))],
    reach: b?.reach ?? [],
    buyer: b?.buyer ?? [],
    offering: b?.offering ?? [],
    words: [
      input.industry,
      p?.primary_category,
      ...(p?.other_categories ?? []),
      ...(p?.services ?? []),
      ...(b?.core_topics ?? []),
      ...(b?.adjacent_topics ?? []),
    ]
      .filter(Boolean)
      .join(" | ")
      .toLowerCase(),
    topics: {
      core: [...(b?.core_topics ?? []), ...(p?.services ?? [])].map((t) => t.toLowerCase()),
      adjacent: (b?.adjacent_topics ?? []).map((t) => t.toLowerCase()),
    },
    exclude: b?.exclude_terms ?? [],
    siteTypes: b?.site_types ?? [],
    hasStreet: Boolean(p?.street),
    serviceArea: Boolean(p?.service_area_business),
  }
}

/**
 * The kinds of site from the setup a catalog category belongs to. Categories that aren't listed
 * (maps, social and company profiles) are basics every client needs, so they're never left out.
 */
const KINDS_OF: Partial<Record<CatalogCategory, SiteType[]>> = {
  citation: ["directories"],
  local_country: ["directories"],
  home_services: ["directories", "marketplaces"],
  professional: ["directories", "associations"],
  b2b_reviews: ["review_platforms"],
  software: ["marketplaces", "review_platforms"],
  ecommerce: ["marketplaces", "review_platforms"],
  publishing: ["niche_blogs", "guest_posts"],
  journalist_requests: ["niche_blogs", "guest_posts", "local_news"],
  press_release: ["local_news", "guest_posts"],
  podcast: ["podcasts"],
  local_play: ["local_news", "associations", "sponsorships", "communities"],
  community: ["communities"],
  marketplace_paid: ["guest_posts"],
}

/** The catalog sites that belong under a tab. A play has no fixed site, so it's never Weekly. */
export const forTab = (sites: CatalogSite[], tab: "onetime" | "weekly") =>
  sites.filter((s) => (tab === "weekly" ? s.cadence !== "one_time" && s.kind === "site" : s.cadence !== "weekly"))

const overlaps = (a: string[], b: string[]) =>
  a.length === 0 || b.length === 0 || a.some((x) => b.includes(x))

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Short keywords ("ai", "bar", "tax") must be whole words; longer ones match a word start ("landscap"). */
export function keywordHit(words: string, keyword: string): boolean {
  const k = keyword.trim().toLowerCase()
  if (!k) return false
  const re =
    k.length <= 3
      ? new RegExp(`(^|[^a-z0-9])${esc(k)}([^a-z0-9]|$)`)
      : new RegExp(`(^|[^a-z0-9])${esc(k)}`)
  return re.test(words)
}

/** The client's own word a keyword matched ("convey" → "conveyancing"), for the reason chip. */
export function matchedWord(words: string, keyword: string): string {
  const k = keyword.trim().toLowerCase()
  const m = new RegExp(`(?:^|[^a-z0-9])(${esc(k)}[a-z0-9-]*)`).exec(words)
  return m?.[1] ?? k
}

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase())

export function matchSite(
  site: CatalogSite,
  ctx: MatchContext,
  countryLabel: (code: string) => string,
): Match {
  const reasons: string[] = []
  const warnings: string[] = []
  let misfit: string | null = null

  const countryHit =
    site.countries.length === 0 || site.countries.some((c) => ctx.countries.includes(c))
  if (!countryHit) misfit = `For ${site.countries.map(countryLabel).join(", ")}`
  const reachHit = overlaps(site.reach, ctx.reach)
  if (!misfit && !reachHit)
    misfit = site.reach.includes("local") ? "For local clients" : "For national and global clients"
  const buyerHit = overlaps(site.buyer, ctx.buyer)
  if (!misfit && !buyerHit)
    misfit = site.buyer.includes("b2b") ? "For B2B clients" : "For consumer (B2C) clients"
  const offeringHit = overlaps(site.offering, ctx.offering)
  if (!misfit && !offeringHit) misfit = `For ${site.offering.join(" / ")} clients`
  const hitWord = site.industries.find((k) => keywordHit(ctx.words, k)) ?? null
  if (!misfit && site.industries.length > 0 && !hitWord) misfit = "For another industry"
  const kinds = KINDS_OF[site.category]
  if (!misfit && kinds && ctx.siteTypes.length > 0 && !kinds.some((k) => ctx.siteTypes.includes(k)))
    misfit = "A kind of site left out in the setup"
  const about = `${site.name} ${site.host} ${site.industries.join(" ")}`.toLowerCase()
  const left = ctx.exclude.find((t) => keywordHit(about, t))
  if (!misfit && left) misfit = `Mentions "${left}", a word to leave out`

  const fits = misfit === null
  const countrySpecific = site.countries.length > 0 && countryHit
  const localFit = ctx.reach.includes("local")
  const benefitFit = localFit
    ? site.benefits.some((b) => b === "citation" || b === "reviews")
    : site.benefits.some((b) => b === "ranking" || b === "ai_visibility")

  if (site.priority === 3) reasons.push("Must-have")
  if (countrySpecific)
    reasons.push(
      site.countries
        .filter((c) => ctx.countries.includes(c))
        .map(countryLabel)
        .join(", "),
    )
  if (hitWord) reasons.push(titleCase(matchedWord(ctx.words, hitWord)))
  if (site.reach.length && reachHit && ctx.reach.length)
    reasons.push(site.reach.includes("local") ? "Local" : "National")
  if (site.buyer.length === 1 && buyerHit && ctx.buyer.length)
    reasons.push(site.buyer[0] === "b2b" ? "B2B" : "B2C")
  if (site.offering.length && offeringHit && ctx.offering.length)
    reasons.push(
      titleCase(
        site.offering.filter((o) => ctx.offering.includes(o)).join(" / ") || site.offering[0],
      ),
    )

  if (site.needs.includes("address") && (!ctx.hasStreet || ctx.serviceArea))
    warnings.push(
      ctx.serviceArea
        ? "Needs an address (the client is a service-area business)"
        : "Needs a street address",
    )
  if (site.needs.includes("postcard")) warnings.push("Postcard verification (5–14 days)")
  if (site.needs.includes("reviews")) warnings.push("Needs reviews first")
  if (site.needs.includes("licence")) warnings.push("Needs a licence or membership")
  if (costsMoney(site.pricing)) warnings.push(site.priceNote ?? "Costs money")

  const score =
    site.priority * 40 +
    (hitWord ? 20 : 0) +
    (countrySpecific ? 15 : 0) +
    (benefitFit ? 15 : 0) +
    ((site.authority ?? 0) >= 60 ? 10 : 0)

  const suggested = fits && (site.priority >= 2 || Boolean(hitWord) || countrySpecific)
  return {
    site,
    fits,
    suggested,
    score,
    reasons: [...new Set(reasons.filter(Boolean))],
    warnings,
    misfit,
  }
}

/** Every active catalog site, matched and ordered best first. */
export function matchCatalog(
  sites: CatalogSite[],
  ctx: MatchContext,
  countryLabel: (code: string) => string,
): Match[] {
  return sites
    .map((s) => matchSite(s, ctx, countryLabel))
    .sort(
      (a, b) => Number(b.fits) - Number(a.fits) || b.score - a.score || a.site.sort - b.site.sort,
    )
}

/**
 * What a weekly catalog site gets for this client when it's added: the same marks a search gives.
 * A site about the client's subject is on topic; a general platform is Medium, never on topic.
 */
export function weeklyMarks(m: Match, ctx: MatchContext) {
  const s = m.site
  const about = (topics: string[]) => topics.find((t) => s.industries.some((k) => keywordHit(t, k)))
  const core = about(ctx.topics.core)
  const adjacent = core ? undefined : about(ctx.topics.adjacent)
  const word = s.industries.find((k) => keywordHit(ctx.words, k))
  const matches = core
    ? `Core topic: ${core}`
    : adjacent
      ? `Related topic: ${adjacent}`
      : word
        ? `Industry: ${matchedWord(ctx.words, word)}`
        : null
  const topicFit = !m.fits ? 2 : matches ? 4 : 3
  const countryFit = s.countries.length === 0 ? 4 : s.countries.some((c) => ctx.countries.includes(c)) ? 5 : 1
  const verdict: "post_here" | "ok" | "avoid" =
    !m.fits ? "avoid" : s.verifiedAt && topicFit >= 4 && countryFit >= 4 && !s.warnings ? "post_here" : "ok"
  return { topicFit, countryFit, verdict, matches }
}

/**
 * The weekly catalog's order: sites about the client's subject come before general platforms, however
 * well known those are. Sites that are equally related keep the best-first order.
 */
export function weeklyOrder(matches: Match[], ctx: MatchContext): Match[] {
  const fit = new Map(matches.map((m) => [m, weeklyMarks(m, ctx).topicFit]))
  return [...matches].sort((a, b) => fit.get(b)! - fit.get(a)!)
}
