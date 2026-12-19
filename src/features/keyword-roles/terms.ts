/**
 * A client's services, cities, brand and topics for the role decision (plan section 6a). Until the
 * team saves the "Services and cities" card, the onboarding profile, the Rankings topic terms and
 * the search locations stand in. Pure except loadClientTerms.
 */
import { normalizeHost } from "@/lib/dataforseo/domains"
import type { Db } from "@/lib/dataforseo/client"
import type { ClientTerm, ClientTerms } from "@/lib/keyword-role/types"

export type ServiceRow = {
  id?: string
  kind: "service" | "city"
  name: string
  synonyms: string[]
  is_main: boolean
  page_id: string | null
}

export type TermSources = {
  clientName: string
  website: string | null
  businessName: string | null
  city: string | null
  serviceAreas: string[]
  primaryCategory: string | null
  otherCategories: string[]
  services: string[]
  topicTerms: string[]
  brandTerms: string[]
  /** Search locations' names ("Phoenix,Arizona,United States"); the home one first. */
  markets: string[]
  lang: string | null
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim()

function uniqueBy<T>(list: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>()
  return list.filter((t) => {
    const k = key(t).toLowerCase()
    if (!k || seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** The list the card starts with: services from the profile, cities from the profile and locations. */
export function suggestedRows(src: TermSources): ServiceRow[] {
  // The business category is a broad word ("Mining"); it's only a service when the profile has none.
  const primary = clean(src.primaryCategory)
  const listed = uniqueBy(src.services.map(clean).filter(Boolean), (s) => s)
  const services = listed.length ? listed : primary ? [primary] : []
  const mainAt = Math.max(0, services.findIndex((s) => s.toLowerCase() === primary.toLowerCase()))
  // Only city-level locations ("Phoenix,Arizona,United States"): a state ("Arizona,United States")
  // or a country isn't a city with a page of its own.
  const marketCities = src.markets.filter((m) => m.split(",").length >= 3).map((m) => clean(m.split(",")[0]))
  const homeCity = clean(src.city) || marketCities[0] || ""
  const cities = uniqueBy([homeCity, ...src.serviceAreas.map((a) => clean(a.split(",")[0])), ...marketCities].filter(Boolean), (s) => s)
  return [
    ...services.slice(0, 40).map((name, i) => ({ kind: "service" as const, name, synonyms: [], is_main: i === mainAt, page_id: null })),
    ...cities.slice(0, 60).map((name, i) => ({ kind: "city" as const, name, synonyms: [], is_main: i === 0 && name === homeCity, page_id: null })),
  ]
}

/** "southafricasdr.com" → "southafricasdr". */
export function domainStem(website: string | null): string | null {
  const host = normalizeHost(website)
  if (!host) return null
  const parts = host.split(".")
  if (parts.length < 2) return host
  // example.co.uk / example.com.au
  const sld = parts.length >= 3 && parts[parts.length - 2].length <= 3 ? parts[parts.length - 3] : parts[parts.length - 2]
  return sld && sld.length >= 4 ? sld : null
}

export function buildTerms(src: TermSources, rows: ServiceRow[]): ClientTerms {
  const toTerm = (r: ServiceRow): ClientTerm => ({ name: r.name, synonyms: r.synonyms, isMain: r.is_main, pageId: r.page_id })
  const services = rows.filter((r) => r.kind === "service").map(toTerm)
  const cities = rows.filter((r) => r.kind === "city").map(toTerm)
  const topics = uniqueBy(
    [...src.topicTerms, clean(src.primaryCategory), ...src.otherCategories].map(clean).filter(Boolean),
    (s) => s,
  )
  const topicSet = new Set([...topics, ...services.map((s) => s.name)].map((t) => t.toLowerCase()))
  // A brand that is also a plain topic ("Mining") would claim every keyword.
  const brand = uniqueBy(
    [clean(src.businessName), clean(src.clientName), domainStem(src.website) ?? "", ...src.brandTerms.map(clean)].filter(
      (b) => b.length >= 3 && !topicSet.has(b.toLowerCase()),
    ),
    (b) => b,
  )
  return { brand, services, cities, topics, domain: normalizeHost(src.website), lang: src.lang ?? "en" }
}

export type LoadedTerms = { terms: ClientTerms; rows: ServiceRow[]; saved: boolean; sources: TermSources; homeMarket: HomeMarket | null }
export type HomeMarket = { id: string; location_code: number; language_code: string; location_name: string }

/** Everything the decision needs about one client. Works with the team's or the service client. */
export async function loadClientTerms(db: Db, clientId: string): Promise<LoadedTerms> {
  const [{ data: client }, { data: bp }, { data: rs }, { data: markets }, { data: saved }] = await Promise.all([
    db.from("clients").select("name, website").eq("id", clientId).maybeSingle(),
    db
      .from("client_business_profiles")
      .select("business_name, city, service_areas, primary_category, other_categories, services")
      .eq("client_id", clientId)
      .maybeSingle(),
    db.from("rank_settings").select("topic_terms, brand_terms, services_saved_at").eq("client_id", clientId).maybeSingle(),
    db
      .from("rank_markets")
      .select("id, is_home, location_code, language_code, location_name, position")
      .eq("client_id", clientId)
      .is("archived_at", null)
      .order("is_home", { ascending: false })
      .order("position"),
    db
      .from("client_services")
      .select("id, kind, name, synonyms, is_main, page_id, position")
      .eq("client_id", clientId)
      .order("position"),
  ])
  const home = markets?.[0] ?? null
  const sources: TermSources = {
    clientName: client?.name ?? "",
    website: client?.website ?? null,
    businessName: bp?.business_name ?? null,
    city: bp?.city ?? null,
    serviceAreas: bp?.service_areas ?? [],
    primaryCategory: bp?.primary_category ?? null,
    otherCategories: bp?.other_categories ?? [],
    services: bp?.services ?? [],
    topicTerms: rs?.topic_terms ?? [],
    brandTerms: rs?.brand_terms ?? [],
    markets: (markets ?? []).map((m) => m.location_name),
    lang: home?.language_code ?? "en",
  }
  const isSaved = !!rs?.services_saved_at
  const rows: ServiceRow[] = isSaved
    ? (saved ?? []).map((r) => ({
        id: r.id,
        kind: r.kind as "service" | "city",
        name: r.name,
        synonyms: r.synonyms,
        is_main: r.is_main,
        page_id: r.page_id,
      }))
    : suggestedRows(sources)
  return {
    terms: buildTerms(sources, rows),
    rows,
    saved: isSaved,
    sources,
    homeMarket: home
      ? { id: home.id, location_code: home.location_code, language_code: home.language_code, location_name: home.location_name }
      : null,
  }
}
