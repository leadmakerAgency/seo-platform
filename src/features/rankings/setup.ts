import "server-only"

import type { Db } from "@/lib/dataforseo/client"
import { normalizeHost } from "@/lib/dataforseo/domains"
import type { Tables } from "@/lib/supabase/database.types"

export type RankSettings = Tables<"rank_settings">

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")

/** Next check: the weekday at 09:00 UTC (02:00 in Phoenix), after `from`. Mirrors private.next_rank_run_at. */
export function nextRunAt(weekday: number, from: Date = new Date()): string {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 9))
  for (let i = 0; i < 8; i++) {
    if (d.getUTCDay() === weekday && d > from) return d.toISOString()
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return d.toISOString()
}

/** Spread clients over the week so 300 checks don't all run on the same night. */
function weekdayFor(clientId: string) {
  let h = 0
  for (const ch of clientId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 7
}

/** Services, categories and industry: the words that make a keyword relevant to this client. */
export function topicTermsFrom(
  profile: { services: string[]; primary_category: string | null; other_categories: string[] } | null,
  industry: string | null,
): string[] {
  const terms = [
    ...(profile?.services ?? []),
    profile?.primary_category ?? "",
    ...(profile?.other_categories ?? []),
    ...(industry ?? "").split(/[,/]/),
  ]
    .map(norm)
    .filter((t) => t.length >= 3 && t.length <= 120)
  return [...new Set(terms)].slice(0, 50)
}

export type ClientRankContext = {
  clientId: string
  name: string
  domain: string | null
  settings: RankSettings
  /** The client has a home search location (rank_markets), chosen by a person in Settings. */
  hasHome: boolean
}

/**
 * The client's rank settings, created on first use. Topic terms come from what the client
 * sells (services, categories, industry). Where to search is never taken from the client's
 * address: it is only what someone picked in Rankings → Settings (rank_markets), see
 * docs/plans/target-locations/00-plan.md.
 */
export async function ensureRankSettings(db: Db, clientId: string): Promise<ClientRankContext> {
  const [{ data: client, error }, { data: profile }, { data: existing }, { data: home }] = await Promise.all([
    db
      .from("clients")
      .select("id, name, website, industry")
      .eq("id", clientId)
      .single(),
    db
      .from("client_business_profiles")
      .select("services, primary_category, other_categories, website")
      .eq("client_id", clientId)
      .maybeSingle(),
    db.from("rank_settings").select("*").eq("client_id", clientId).maybeSingle(),
    db.from("rank_markets").select("id").eq("client_id", clientId).eq("is_home", true).maybeSingle(),
  ])
  if (error || !client) throw new Error(`Client not found: ${error?.message ?? clientId}`)

  let settings = existing
  if (!settings) {
    const weekday = weekdayFor(clientId)
    const { data: created, error: insertError } = await db
      .from("rank_settings")
      .upsert(
        {
          client_id: clientId,
          check_weekday: weekday,
          topic_terms: topicTermsFrom(profile, client.industry),
        },
        { onConflict: "client_id", ignoreDuplicates: true },
      )
      .select("*")
      .maybeSingle()
    if (insertError) throw new Error(`Could not create rank settings: ${insertError.message}`)
    settings =
      created ?? (await db.from("rank_settings").select("*").eq("client_id", clientId).single()).data!
  }

  return {
    clientId,
    name: client.name,
    domain: normalizeHost(client.website ?? profile?.website ?? null),
    settings,
    hasHome: Boolean(home),
  }
}
