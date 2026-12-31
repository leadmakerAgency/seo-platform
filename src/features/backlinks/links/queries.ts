import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { RejectReason } from "../constants"
import { displayHost } from "../site-key"
import type { LinksKind, PostSiteStatus, PostType, SearchMode } from "./constants"
import type { Evidence } from "./page-check"

/** Reads for the One-time and Weekly tabs. Everything goes through RLS (VAs see only their clients). */

export type WeeklySite = {
  id: string
  status: PostSiteStatus
  /** The topic place when there is one, else the site. */
  name: string
  /** The site it's on, e.g. "reddit.com". */
  site: string
  spaceName: string | null
  spaceKey: string
  spaceUrl: string | null
  /** Where to open it. */
  url: string
  postTypes: PostType[]
  foundIn: SearchMode[]
  rankStandard: number | null
  rankAi: number | null
  filterReason: string | null
  rejectReason: RejectReason | null
  rejectNote: string | null
  topicFit: number | null
  countryFit: number | null
  verdict: string | null
  /** The page was opened once; until then the verdict comes from the search result alone. */
  checkedPage: boolean
  evidence: Evidence[]
  matches: string | null
  why: string | null
  rulesNote: string | null
  rulesUrl: string | null
  notes: string | null
  authority: number | null
  authorityStatus: string | null
  spam: number | null
  createdAt: string
}

const PAGE = 1000

export async function getWeeklySites(clientId: string): Promise<WeeklySite[]> {
  const supabase = await createSupabaseServerClient()
  const read = (from: number) =>
    supabase
      .from("backlink_post_sites")
      .select(
        "id, status, space_name, space_key, space_url, post_types, found_in, rank_standard, rank_ai, filter_reason, reject_reason, reject_note, topic_fit, country_fit, verdict, checked_page, evidence, matches, why, rules_note, rules_url, notes, found_url, created_at, directory:directories!inner(name, site_key, authority, authority_status, spam_score)",
      )
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1)

  const rows: NonNullable<Awaited<ReturnType<typeof read>>["data"]> = []
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error } = await read(from)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < PAGE) break
  }

  return rows.map((r) => {
    const d = r.directory
    const site = displayHost(d.site_key)
    return {
      id: r.id,
      status: r.status,
      name: r.space_name ?? d.name,
      site,
      spaceName: r.space_name,
      spaceKey: r.space_key,
      spaceUrl: r.space_url,
      url: r.space_url ?? r.found_url ?? `https://${d.site_key}`,
      postTypes: r.post_types,
      foundIn: r.found_in as SearchMode[],
      rankStandard: r.rank_standard,
      rankAi: r.rank_ai,
      filterReason: r.filter_reason,
      rejectReason: r.reject_reason,
      rejectNote: r.reject_note,
      topicFit: r.topic_fit,
      countryFit: r.country_fit,
      verdict: r.verdict,
      checkedPage: r.checked_page,
      evidence: Array.isArray(r.evidence) ? (r.evidence as unknown as Evidence[]) : [],
      matches: r.matches,
      why: r.why,
      rulesNote: r.rules_note,
      rulesUrl: r.rules_url,
      notes: r.notes,
      authority: d.authority,
      authorityStatus: d.authority_status,
      spam: d.spam_score,
      createdAt: r.created_at,
    }
  })
}

/**
 * The number on each tab: what waits for a decision there (Standard, AI), or what there is to work
 * on (Manual: open listings, and the sites the client posts on).
 */
export async function getLinkTabCounts(
  clientId: string,
  mode: SearchMode,
): Promise<Record<LinksKind, number>> {
  const supabase = await createSupabaseServerClient()
  const head = { count: "exact", head: true } as const
  const weekly = supabase.from("backlink_post_sites").select("id", head).eq("client_id", clientId)
  const [onetime, week] = await Promise.all([
    mode === "standard"
      ? supabase
          .from("backlink_opportunities")
          .select("id", head)
          .eq("client_id", clientId)
          .eq("status", "pending_review")
          .in("source", ["search", "ai_visibility"])
      : mode === "ai"
        ? supabase
            .from("ai_link_prospects")
            .select("id", head)
            .eq("client_id", clientId)
            .eq("status", "pending_review")
        : supabase
            .from("backlink_submissions")
            .select("id", head)
            .eq("client_id", clientId)
            .in("status", ["todo", "doing", "submitted", "blocked"]),
    mode === "standard"
      ? weekly.eq("status", "suggested").not("rank_standard", "is", null)
      : mode === "ai"
        ? weekly.eq("status", "suggested").not("rank_ai", "is", null)
        : weekly.eq("status", "active"),
  ])
  if (onetime.error) throw new Error(onetime.error.message)
  if (week.error) throw new Error(week.error.message)
  return { onetime: onetime.count ?? 0, weekly: week.count ?? 0 }
}
