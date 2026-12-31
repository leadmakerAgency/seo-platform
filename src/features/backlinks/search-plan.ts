import { hasLocal, hasWide, type Brief } from "./brief"
import type { FootprintScope } from "./constants"
import { cleanTerm, normQuery } from "./footprints"

/**
 * The searches one Find places run makes (pure): the brief's reach, buyer, offering, site
 * types and topics × the places ticked. Built in the action, checked and saved by
 * public.request_backlink_discovery (≤ 60), then run by the job as saved.
 *
 * Every phrase holds one of the client's topics, services, industry or places. A run looks for
 * One-time links, Weekly ones, or both; "both" shares the 60 (36 + 24), so the price stays the same.
 * The most useful searches come first: what doesn't fit is left out, and `uncovered` names the
 * places that would get nothing.
 */

export type LooksFor = "both" | "onetime" | "weekly"
export const LOOKS_FOR = ["both", "onetime", "weekly"] as const

export const MAX_PLAN = 60
/** How "both" shares the 60. request_backlink_discovery checks the same numbers. */
export const BOTH_SHARE = { onetime: 36, weekly: 24 } as const
export const SEARCH_COST = 0.006

export type PlanFootprint = {
  id: string
  template: string
  scope: FootprintScope
  reach: string[]
  buyer: string[]
  offering: string[]
  site_type: string | null
  priority: number
  /** The tab it looks for (backlink_footprints.links). */
  links: "onetime" | "weekly"
}

export type PlanPlace = {
  id: string
  label: string
  searchName: string
  kind: "city" | "region" | "country"
  regionName: string | null
}

export type PlanGroup = "place" | "topic" | "service" | "buyer" | "industry" | "weekly"

export type PlannedQuery = {
  footprint_id: string
  scope: FootprintScope
  target_id: string
  query: string
  group: PlanGroup
}

export type SearchPlan = {
  queries: PlannedQuery[]
  /** Searches per group and per place, for the dialog. */
  groups: Record<PlanGroup, number>
  perPlace: Record<string, number>
  /** Less useful searches that didn't fit under the cap. */
  dropped: number
  /** Ticked places left without a single search (target ids). */
  uncovered: string[]
}

const PLACE_PER_PLACE = 6
const SERVICE_PER_PLACE = 2
const CORE_TEMPLATES = 4
const ADJACENT_TEMPLATES = 2
const BUYER_MAX = 6
const INDUSTRY_MAX = 4
const WEEKLY_INDUSTRY_MAX = 2
/** Weekly: every 4th search is on an adjacent topic, the others on core topics. */
const WEEKLY_ADJACENT_EVERY = 4

const overlaps = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x))

const applies = (f: PlanFootprint, b: Brief) =>
  overlaps(f.reach, b.reach) &&
  overlaps(f.buyer, b.buyer) &&
  overlaps(f.offering, b.offering) &&
  (!f.site_type || (b.site_types as string[]).includes(f.site_type)) &&
  !/\{(city|state_code)\}/.test(f.template)

/** One from each list in turn: [a1, b1, c1, a2, b2, …]. */
function interleave<T>(lists: T[][]): T[] {
  const out: T[] = []
  const longest = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < longest; i++) for (const l of lists) if (i < l.length) out.push(l[i])
  return out
}

const withPlace = (f: PlanFootprint) => f.template.includes("{place}")

export function buildSearchPlan(input: {
  footprints: PlanFootprint[]
  brief: Brief
  places: PlanPlace[]
  services: string[]
  industry: string | null
  looksFor?: LooksFor
  max?: number
}): SearchPlan {
  const { brief, places } = input
  const max = input.max ?? MAX_PLAN
  const looksFor = input.looksFor ?? "both"
  const cap = {
    onetime: looksFor === "both" ? Math.min(max, BOTH_SHARE.onetime) : looksFor === "onetime" ? max : 0,
    weekly: looksFor === "both" ? Math.min(Math.max(0, max - BOTH_SHARE.onetime), BOTH_SHARE.weekly) : looksFor === "weekly" ? max : 0,
  }
  const all = input.footprints
    .filter((f) => applies(f, brief))
    .sort((a, b) => a.priority - b.priority || a.template.localeCompare(b.template))
  const services = [...new Set(input.services.map(cleanTerm).filter((s): s is string => Boolean(s)))].slice(0, 3)
  const industry = cleanTerm(input.industry)
  const core = [...new Set(brief.core_topics.map((t) => normQuery(t)).filter(Boolean))]
  const adjacent = [...new Set(brief.adjacent_topics.map((t) => normQuery(t)).filter((t) => t && !core.includes(t)))]

  const seen = new Set<string>()
  const query = (f: PlanFootprint, place: PlanPlace, group: PlanGroup, extra: Record<string, string | null> = {}): PlannedQuery | null => {
    const values: Record<string, string | null> = {
      place: normQuery(place.searchName),
      state: place.regionName ? normQuery(place.regionName) : null,
      industry,
      ...extra,
    }
    let missing = false
    const text = normQuery(
      f.template.replace(/\{(place|topic|service|industry|state|city|state_code)\}/g, (_, key: string) => {
        const v = values[key] ?? null
        if (!v) missing = true
        return v ?? ""
      }),
    )
    const key = `${place.id}|${text}`
    if (missing || !text || /[:{}"]/.test(text) || seen.has(key)) return null
    seen.add(key)
    return { footprint_id: f.id, scope: f.scope, target_id: place.id, query: text, group }
  }

  // Local customers: each city/region's own searches and topics there. National/global
  // customers: topic searches from each country. Both ticked: both, sharing the searches.
  const local = hasLocal(brief)
  const wide = hasWide(brief)
  const mixed = local && wide
  let localPlaces = local ? places.filter((p) => p.kind !== "country") : []
  let markets = wide ? places.filter((p) => p.kind === "country") : []
  if (local && !wide && localPlaces.length === 0) localPlaces = places
  if (wide && !local && markets.length === 0) markets = places
  if (mixed && markets.length === 0 && localPlaces.length === 0) markets = places
  const used = [...markets, ...localPlaces]

  const onetime = cap.onetime ? onetimeQueries() : []
  const weekly = cap.weekly ? weeklyQueries() : []
  const queries = [...onetime.slice(0, cap.onetime), ...weekly.slice(0, cap.weekly)]
  const dropped = onetime.length + weekly.length - queries.length

  function onetimeQueries(): PlannedQuery[] {
    const anchor = used[0]
    if (!anchor) return []
    const fps = all.filter((f) => f.links === "onetime")
    const geo = fps.filter((f) => f.scope === "geo")
    const topicPlaced = fps.filter((f) => f.scope === "topic" && withPlace(f))
    const topicFree = fps.filter((f) => f.scope === "topic" && !withPlace(f))

    /** Up to `perTopic` searches for each topic, the first of every topic before the second. */
    const topicRound = (place: PlanPlace, list: PlanFootprint[], topics: string[], perTopic: number) => {
      const perTopicLists = topics.map((topic) => {
        const out: PlannedQuery[] = []
        for (const f of list) {
          if (out.length >= perTopic) break
          const q = query(f, place, "topic", { topic })
          if (q) out.push(q)
        }
        return out
      })
      return interleave(perTopicLists)
    }

    // 1. Each local place's own searches: one of each kind of site first (directory,
    //    chamber, local news, sponsorship…), then more.
    const firstOfKind = geo.filter((f, i) => geo.findIndex((g) => g.site_type === f.site_type) === i)
    const placeOrder = [...firstOfKind, ...geo.filter((f) => !firstOfKind.includes(f))]
    const placeQs = interleave(
      localPlaces.map((place) =>
        placeOrder
          .slice(0, mixed ? 4 : PLACE_PER_PLACE)
          .map((f) => query(f, place, "place"))
          .filter((q): q is PlannedQuery => q !== null),
      ),
    )
    // 2. Core topics: in each local place, from the first country, and from the other countries.
    const coreQs = interleave([
      interleave(localPlaces.map((p) => topicRound(p, topicPlaced, core, mixed ? 2 : 3))),
      markets.length ? topicRound(markets[0], topicFree, core, mixed ? 3 : CORE_TEMPLATES) : topicRound(anchor, topicFree, core, 1),
      interleave(markets.slice(1).map((m) => topicRound(m, topicFree, core, 2))),
    ])
    // 3. The client's services in each place, what the buyers read, adjacent topics, the industry.
    const serviceQs = interleave(
      localPlaces.map((place) => {
        const out: PlannedQuery[] = []
        for (const f of fps.filter((x) => x.scope === "service"))
          for (const service of services) {
            if (out.length >= SERVICE_PER_PLACE) break
            const q = query(f, place, "service", { service })
            if (q) out.push(q)
          }
        return out
      }),
    )
    const buyerQs = fps
      .filter((f) => f.scope === "buyer")
      .slice(0, BUYER_MAX)
      .map((f) => query(f, anchor, "buyer", { topic: core[0] ?? null, service: services[0] ?? core[0] ?? null }))
      .filter((q): q is PlannedQuery => q !== null)
    const adjacentQs = interleave([
      markets.length ? topicRound(markets[0], topicFree, adjacent, ADJACENT_TEMPLATES) : [],
      ...localPlaces.map((p) => topicRound(p, topicPlaced, adjacent, 1)),
    ])
    const industryQs = fps
      .filter((f) => f.scope === "industry")
      .slice(0, INDUSTRY_MAX)
      .map((f) => query(f, anchor, "industry"))
      .filter((q): q is PlannedQuery => q !== null)

    // The place's own searches get at most a third and core topics half, so a client with many
    // places still gets searches about what it sells. What is left over fills up in this order.
    const placeShare = Math.max(Math.ceil(cap.onetime / 3), Math.min(localPlaces.length, cap.onetime))
    const coreShare = Math.floor(cap.onetime / 2)
    return [
      ...placeQs.slice(0, placeShare),
      ...coreQs.slice(0, coreShare),
      ...interleave([serviceQs, buyerQs, adjacentQs, industryQs]),
      ...coreQs.slice(coreShare),
      ...placeQs.slice(placeShare),
    ]
  }

  /** Places to post on: a different kind for each topic in turn, from every place. */
  function weeklyQueries(): PlannedQuery[] {
    if (!used.length) return []
    const fps = all.filter((f) => f.links === "weekly")
    const topicFps = fps.filter((f) => f.scope === "topic")
    const free = markets.length ? markets : [used[0]]
    const uses = new Map<string, number>()
    let placedTurn = 0
    let freeTurn = 0
    const round = (topics: string[], limit: number) => {
      const out: PlannedQuery[] = []
      const left = topics.map((topic) => ({ topic, fps: [...topicFps] }))
      while (out.length < limit && left.some((l) => l.fps.length)) {
        for (const l of left) {
          if (out.length >= limit || !l.fps.length) continue
          // The kind used least so far; ties by priority (the list's order).
          const f = l.fps.reduce((best, x) => ((uses.get(x.id) ?? 0) < (uses.get(best.id) ?? 0) ? x : best))
          l.fps = l.fps.filter((x) => x !== f)
          const place = withPlace(f) ? used[placedTurn++ % used.length] : free[freeTurn++ % free.length]
          const q = query(f, place, "weekly", { topic: l.topic })
          if (!q) continue
          uses.set(f.id, (uses.get(f.id) ?? 0) + 1)
          out.push(q)
        }
      }
      return out
    }
    const coreQs = round(core, MAX_PLAN)
    const adjacentQs = round(adjacent, MAX_PLAN)
    const industryQs = fps
      .filter((f) => f.scope === "industry")
      .slice(0, WEEKLY_INDUSTRY_MAX)
      .map((f) => query(f, used[0], "weekly"))
      .filter((q): q is PlannedQuery => q !== null)
    const out: PlannedQuery[] = []
    const others = [...adjacentQs, ...industryQs]
    for (const q of coreQs) {
      out.push(q)
      if (out.length % WEEKLY_ADJACENT_EVERY === WEEKLY_ADJACENT_EVERY - 1 && others.length) out.push(others.shift()!)
    }
    return [...out, ...others]
  }

  const groups: Record<PlanGroup, number> = { place: 0, topic: 0, service: 0, buyer: 0, industry: 0, weekly: 0 }
  const perPlace: Record<string, number> = {}
  for (const q of queries) {
    groups[q.group]++
    perPlace[q.target_id] = (perPlace[q.target_id] ?? 0) + 1
  }
  const uncovered = dropped > 0 ? used.filter((p) => !perPlace[p.id]).map((p) => p.id) : []
  return { queries, groups, perPlace, dropped, uncovered }
}
