import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import { ENGINES, type Engine } from "./constants"

/**
 * A client's search locations (docs/plans/rankings-countries/00-plan.md): one home, up to 9 more.
 * Read through RLS, like the rest of Rankings.
 */
export type Market = {
  id: string
  slug: string
  isHome: boolean
  countryIso: string
  locationCode: number
  /** DataForSEO's full name, e.g. "Toronto,Ontario,Canada". */
  locationName: string
  countryLocationCode: number | null
  bingLocationCode: number | null
  language: string
  engines: Engine[]
  /** Tracked keywords checked here. */
  keywords: number
}

export type MarketsData = {
  markets: Market[]
  /** keyword id → the location ids it's checked in. */
  keywordMarkets: Map<string, string[]>
}

export async function getMarkets(clientId: string): Promise<MarketsData> {
  const supabase = await createSupabaseServerClient()
  const [markets, tracked] = await Promise.all([
    supabase
      .from("rank_markets")
      .select(
        "id, slug, is_home, country_iso, location_code, location_name, country_location_code, bing_location_code, language_code, engines",
      )
      .eq("client_id", clientId)
      .is("archived_at", null)
      .order("is_home", { ascending: false })
      .order("position")
      .order("created_at"),
    supabase
      .from("keywords")
      .select("id")
      .eq("client_id", clientId)
      .is("archived_at", null)
      .eq("tracked", true),
  ])

  const trackedIds = new Set((tracked.data ?? []).map((k) => k.id))
  const keywordMarkets = new Map<string, string[]>()
  for (let from = 0; from < 50_000; from += 1000) {
    const { data } = await supabase
      .from("keyword_markets")
      .select("keyword_id, market_id")
      .eq("client_id", clientId)
      .order("keyword_id")
      .order("market_id")
      .range(from, from + 999)
    for (const r of data ?? []) {
      if (!trackedIds.has(r.keyword_id)) continue
      keywordMarkets.set(r.keyword_id, [...(keywordMarkets.get(r.keyword_id) ?? []), r.market_id])
    }
    if (!data || data.length < 1000) break
  }

  const counts = new Map<string, number>()
  for (const ids of keywordMarkets.values()) for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)

  return {
    markets: (markets.data ?? []).map((m) => ({
      id: m.id,
      slug: m.slug,
      isHome: m.is_home,
      countryIso: m.country_iso,
      locationCode: m.location_code,
      locationName: m.location_name,
      countryLocationCode: m.country_location_code,
      bingLocationCode: m.bing_location_code,
      language: m.language_code,
      engines: ENGINES.filter((e) => m.engines.includes(e)),
      keywords: counts.get(m.id) ?? 0,
    })),
    keywordMarkets,
  }
}
