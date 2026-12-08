"use server"

import { after } from "next/server"
import { refresh } from "next/cache"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import { isCountryCode } from "@/lib/countries"
import type { Db } from "@/lib/dataforseo/client"
import { hasDataForSeo } from "@/lib/env.server"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { ENGINES } from "./constants"
import { syncCountryLocations } from "./locations"
import { startQueuedRuns } from "./tracker"

/**
 * Search locations (docs/plans/rankings-countries/04-settings.md). Admins and account managers;
 * the database functions check the role and the client again.
 */

async function guard(): Promise<string | null> {
  try {
    await requirePermission("rankings.manage")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)
const LANGUAGE = /^[a-z]{2,3}(-[a-zA-Z]{2,4})?$/

/** Our location functions word their own errors for the team. */
function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  const own = ["P0001", "P0002", "22023", "42501"]
  return error?.code && own.includes(error.code) && error.message ? error.message : fallback
}

function cleanEngines(list: string[] | undefined): string[] | null {
  if (list === undefined) return null
  return [...new Set(list.filter((e) => (ENGINES as string[]).includes(e)))]
}

/** New checks start right after the response (the 10-minute cron catches anything missed). */
function startRunsSoon() {
  if (!hasDataForSeo() || !hasSupabaseSecretKey()) return
  after(async () => {
    try {
      await startQueuedRuns(createSupabaseAdminClient() as Db, 5)
    } catch (e) {
      console.error("[rankings] could not start runs", e)
    }
  })
}

export type CountryPlaces = { iso: string; whole: { code: number; name: string } | null; places: number }

/**
 * Makes sure a country's places are downloaded (free DataForSEO calls, a few seconds, at most
 * once a month per country) and returns the whole-country option.
 */
export async function prepareCountry(countryIso: string): Promise<ActionResult<CountryPlaces>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  const iso = countryIso.toUpperCase()
  if (!isCountryCode(iso)) return { ok: false, error: "Pick a country from the list." }

  const supabase = await createSupabaseServerClient()
  const count = async () =>
    (
      await supabase
        .from("dfs_locations")
        .select("code", { count: "exact", head: true })
        .eq("source", "google")
        .eq("country_iso", iso)
    ).count ?? 0

  let places = await count()
  if (places === 0) {
    if (!hasDataForSeo() || !hasSupabaseSecretKey())
      return { ok: false, error: "DataForSEO isn't connected yet, so the places for this country can't be downloaded." }
    try {
      await syncCountryLocations(createSupabaseAdminClient() as Db, iso)
    } catch (e) {
      console.error("[rankings] location sync failed", iso, e)
      return { ok: false, error: "Couldn't get the places for this country from DataForSEO. Try again in a minute." }
    }
    places = await count()
    if (places === 0) return { ok: false, error: "DataForSEO can't check rankings in this country." }
  }

  const { data: whole } = await supabase
    .from("dfs_locations")
    .select("code, name")
    .eq("source", "google")
    .eq("country_iso", iso)
    .eq("type", "Country")
    .limit(1)
    .maybeSingle()
  return { ok: true, data: { iso, whole: whole ?? null, places } }
}

export async function addLocation(
  clientId: string,
  input: { locationCode: number; engines: string[]; language: string; checkAll: boolean },
): Promise<ActionResult<{ id: string }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  if (!Number.isInteger(input.locationCode)) return { ok: false, error: "Pick a place from the list." }
  const engines = cleanEngines(input.engines) ?? []
  if (engines.length === 0) return { ok: false, error: "Check at least one search engine." }
  if (!LANGUAGE.test(input.language)) return { ok: false, error: "Pick a language." }

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("add_rank_market", {
    p_client_id: clientId,
    p_location_code: input.locationCode,
    p_engines: engines,
    p_language: input.language,
    p_check_all: Boolean(input.checkAll),
  })
  if (error || !data) return { ok: false, error: dbError(error, "Couldn't add the location. Try again.") }
  if (input.checkAll) startRunsSoon()
  refresh()
  return { ok: true, data: { id: data } }
}

export async function updateLocation(
  id: string,
  input: { locationCode?: number; engines?: string[]; language?: string },
): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id)) return { ok: false, error: "Unknown location." }
  const patch: Record<string, unknown> = {}
  if (input.locationCode !== undefined) {
    if (!Number.isInteger(input.locationCode)) return { ok: false, error: "Pick a place from the list." }
    patch.location_code = input.locationCode
  }
  const engines = cleanEngines(input.engines)
  if (engines) {
    if (engines.length === 0) return { ok: false, error: "Check at least one search engine." }
    patch.engines = engines
  }
  if (input.language !== undefined) {
    if (!LANGUAGE.test(input.language)) return { ok: false, error: "Pick a language." }
    patch.language_code = input.language
  }
  if (Object.keys(patch).length === 0) return { ok: true }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("update_rank_market", { p_id: id, p: patch as Json })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the location. Try again.") }
  refresh()
  return { ok: true }
}

export async function removeLocation(id: string): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id)) return { ok: false, error: "Unknown location." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("archive_rank_market", { p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't remove the location. Try again.") }
  refresh()
  return { ok: true }
}

export async function makeHome(id: string): Promise<ActionResult> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id)) return { ok: false, error: "Unknown location." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("set_home_market", { p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't change the home location. Try again.") }
  refresh()
  return { ok: true }
}

/** Where keywords are checked: add, remove, or set exactly these locations. */
export async function setKeywordLocations(
  clientId: string,
  keywordIds: string[],
  marketIds: string[],
  mode: "add" | "remove" | "set",
): Promise<ActionResult<{ changed: number }>> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  if (!["add", "remove", "set"].includes(mode)) return { ok: false, error: "Unknown change." }
  if (!keywordIds.length || keywordIds.length > 500 || !keywordIds.every(isUuid))
    return { ok: false, error: "Pick between 1 and 500 keywords." }
  if (marketIds.length > 10 || !marketIds.every(isUuid)) return { ok: false, error: "Unknown location." }

  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("set_keyword_markets", {
    p_client_id: clientId,
    p_keyword_ids: keywordIds,
    p_market_ids: marketIds,
    p_mode: mode,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't change where the keywords are checked. Try again.") }
  if (mode !== "remove" && (data ?? 0) > 0) startRunsSoon()
  refresh()
  return { ok: true, data: { changed: data ?? 0 } }
}
