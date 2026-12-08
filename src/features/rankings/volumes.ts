import "server-only"

import { adsSearchVolume } from "@/lib/dataforseo/api"
import type { Db } from "@/lib/dataforseo/client"
import type { Json, TablesInsert } from "@/lib/supabase/database.types"

/**
 * Monthly searches for tracked keywords in each search location (Google Ads), so every location's
 * keyword table has volumes without a research run (docs/plans/rankings-countries/06-research.md).
 * Runs at the start of each rank run: only keywords with no volume there, or one older than
 * CACHE_DAYS, are looked up. One Ads call per location, at most 1,000 keywords.
 */

const CACHE_DAYS = 35
const MAX_PER_CALL = 1000

export type VolumePlace = { locationCode: number; language: string; keywords: string[] }

async function overBudget(db: Db): Promise<boolean> {
  const { data } = await db.rpc("dfs_budget_status")
  return Boolean((data as { over_budget?: boolean } | null)?.over_budget)
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")

export async function refreshVolumes(db: Db, clientId: string, places: VolumePlace[], ref: string): Promise<number> {
  const since = new Date(Date.now() - CACHE_DAYS * 86_400_000).toISOString()
  let looked = 0
  for (const place of places) {
    const wanted = [...new Set(place.keywords.map(norm))].filter(Boolean)
    if (!wanted.length) continue

    const fresh = new Set<string>()
    for (let i = 0; i < wanted.length; i += 300) {
      const { data } = await db
        .from("keyword_metrics")
        .select("keyword_norm")
        .eq("source", "google_ads")
        .eq("location_code", place.locationCode)
        .eq("language_code", place.language)
        .gte("fetched_at", since)
        .in("keyword_norm", wanted.slice(i, i + 300))
      for (const m of data ?? []) fresh.add(m.keyword_norm)
    }
    const missing = wanted.filter((k) => !fresh.has(k)).slice(0, MAX_PER_CALL)
    if (!missing.length) continue
    if (await overBudget(db)) return looked

    const rows = await adsSearchVolume(db, missing, place.locationCode, place.language, { clientId, ref })
    const now = new Date().toISOString()
    const seen = new Set<string>()
    const metrics: TablesInsert<"keyword_metrics">[] = []
    for (const r of rows) {
      const k = norm(r.keyword)
      if (seen.has(k)) continue
      seen.add(k)
      metrics.push({
        keyword_norm: k,
        location_code: place.locationCode,
        language_code: place.language,
        source: "google_ads",
        search_volume: r.search_volume,
        monthly_searches: (r.monthly_searches ?? null) as Json,
        cpc: r.cpc,
        competition: r.competition_index !== null ? Math.min(1, Math.max(0, r.competition_index / 100)) : null,
        competition_level: r.competition && ["LOW", "MEDIUM", "HIGH"].includes(r.competition) ? r.competition : null,
        fetched_at: now,
      })
    }
    // Keywords Google returned nothing for still count as looked up (no searches there).
    for (const k of missing) {
      if (!seen.has(k)) {
        metrics.push({
          keyword_norm: k,
          location_code: place.locationCode,
          language_code: place.language,
          source: "google_ads",
          search_volume: 0,
          fetched_at: now,
        })
      }
    }
    for (let i = 0; i < metrics.length; i += 500) {
      const { error } = await db.from("keyword_metrics").upsert(metrics.slice(i, i + 500))
      if (error) throw new Error(`Could not save search volumes: ${error.message}`)
    }
    looked += missing.length
  }
  return looked
}
