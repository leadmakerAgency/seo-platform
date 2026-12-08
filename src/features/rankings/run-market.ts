import "server-only"

import type { Db } from "@/lib/dataforseo/client"
import { placeShort } from "./place-names"

/** The search location a research run or scan is for (docs/plans/rankings-countries/06-research.md). */
export type RunMarket = {
  id: string
  isHome: boolean
  countryIso: string
  /** Google / Ads location: the country itself or a city or region in it. */
  locationCode: number
  locationName: string
  /** The country's code, for Labs. */
  countryLocationCode: number | null
  language: string
  /** The city or region's short name; null for a whole country. */
  city: string | null
}

/**
 * The given live location, else the home one. Null when the client has none yet. A run asked for
 * without a location (null) is saved as the home one, so later reads know where it ran.
 */
export async function loadRunMarket(
  db: Db,
  clientId: string,
  marketId: string | null,
  row?: { table: "keyword_research_runs" | "rank_scans"; id: string },
): Promise<RunMarket | null> {
  let query = db
    .from("rank_markets")
    .select("id, is_home, country_iso, location_code, location_name, country_location_code, language_code, archived_at")
    .eq("client_id", clientId)
  query = marketId ? query.eq("id", marketId) : query.eq("is_home", true)
  const { data, error } = await query.maybeSingle()
  if (error) throw new Error(`Could not load the location: ${error.message}`)
  if (!data) return null
  if (data.archived_at) throw new Error("That location isn't checked for this client any more.")
  if (!marketId && row) await db.from(row.table).update({ market_id: data.id }).eq("id", row.id)
  const parts = data.location_name.split(",")
  return {
    id: data.id,
    isHome: data.is_home,
    countryIso: data.country_iso,
    locationCode: data.location_code,
    locationName: data.location_name,
    countryLocationCode: data.country_location_code,
    language: data.language_code,
    city: parts.length > 1 ? placeShort(data.location_name) : null,
  }
}
