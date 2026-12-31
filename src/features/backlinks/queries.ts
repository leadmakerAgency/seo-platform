import "server-only"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { Tables } from "@/lib/supabase/database.types"
import {
  costOf,
  stepFor,
  type CostKind,
  type DirectoryType,
  type FilterReason,
  type OpportunityStatus,
  type RejectReason,
  type WhatToDo,
} from "./constants"
import { snapshotOf, type BriefSnapshot } from "./brief"
import { scoreOf } from "./scoring"
import { displayHost } from "./site-key"

/** Reads for the Backlinks page. Everything goes through RLS (VAs see only their clients). */

export type PlaceHit = {
  query: string
  position: number | null
  url: string | null
  /** The place the search was for (null: an industry search). */
  targetId: string | null
}

export type Place = {
  id: string
  status: OpportunityStatus
  filterReason: FilterReason | null
  isCore: boolean
  isLocal: boolean
  name: string
  site: string
  type: DirectoryType
  foundUrl: string | null
  foundTitle: string | null
  foundSnippet: string | null
  bestPosition: number | null
  relevance: number
  score: number
  authority: number | null
  authorityStatus: string | null
  spam: number | null
  checkedAt: string | null
  hits: PlaceHit[]
  searches: number
  /** The client's places whose searches found it. */
  targetIds: string[]
  /** search = found by Find places; core / brief = the Basics tab. */
  source: "search" | "core" | "brief" | "ai_visibility"
  matchedTopic: string | null
  topicFit: number | null
  aiFit: number | null
  aiVerdict: string | null
  aiReason: string | null
  /** What gets the link: from the review, else the usual step for this kind of site. */
  whatToDo: WhatToDo | null
  cost: CostKind
  /** 1–5: is it for the client's countries and places. */
  countryFit: number | null
  /** The topic, buyers or place in the setup it matches. */
  matches: string | null
  /** 1–30 in Review. */
  shortlistRank: number | null
  rejectReason: RejectReason | null
  rejectNote: string | null
  decidedAt: string | null
  notes: string | null
  createdAt: string
  directory: {
    id: string
    status: "active" | "blocked"
    blockedReason: string | null
    submitUrl: string | null
    costType: string
    notes: string | null
    typeSource: string
  }
}

export type RunInfo = {
  id: string
  status: Tables<"backlink_runs">["status"]
  createdAt: string
  finishedAt: string | null
  queriesDone: number
  queriesTotal: number
  cost: number
  error: string | null
  counts: Record<string, unknown>
  params: {
    places?: { id: string; label: string; search_name: string }[]
    services?: string[]
  }
}

/** A place the client wants to be found in (backlink_targets, via backlink_quota). */
export type Target = {
  id: string
  label: string
  kind: "city" | "region" | "country"
  countryIso: string
  locationName: string
  searchName: string
  active: boolean
  lastSearchedAt: string | null
  /** Set while the place was searched in the last 24 hours. */
  searchableAt: string | null
  /** Places found for it (not counting hidden ones). */
  places: number
}

export type Quota = {
  used: number
  limit: number
  nextSearchAt: string | null
  budgetProblem: string | null
  access: "unknown" | "ok" | "denied"
  openRun: {
    id: string
    status: string
    kind: "search" | "rerank"
    step: number
    queries_done: number
    queries_total: number
    target_ids: string[]
  } | null
  strengthRunning: boolean
  targets: Target[]
  briefVersion: number | null
  /** What the brief still needs before Find places can run (empty = ready). */
  briefMissing: string[]
  aiBudgetProblem: string | null
  /** Searches one place adds to a run, searches every run makes once, and the cap. */
  perPlace: number
  fixed: number
  maxSearches: number
}

/** What Standard Search is doing: its limits, the last run and the last one that finished. */
export type RunState = {
  quota: Quota | null
  lastRun: RunInfo | null
  /** The setup version the saved results were last sorted with. */
  lastDone: { id: string; briefVersion: number | null } | null
}

export type BacklinksData = {
  brief: BriefSnapshot | null
  places: Place[]
  run: RunState
  /** Listings a month in the client's plan (clients.backlinks_target). */
  target: number
}

const PAGE = 1000

async function all<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
) {
  const out: T[] = []
  for (let from = 0; from < 20_000; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < PAGE) break
  }
  return out
}

export async function getBacklinksData(clientId: string): Promise<BacklinksData> {
  const supabase = await createSupabaseServerClient()

  const [opps, hits, run, { data: client }, { data: briefRow }] = await Promise.all([
    all((from, to) =>
      supabase
        .from("backlink_opportunities")
        .select(
          "id, status, filter_reason, is_core, is_local, target_ids, source, matched_topic, topic_fit, rule_score, ai_fit, ai_verdict, ai_reason, what_to_do, country_fit, matches, shortlist_rank, found_url, found_title, found_snippet, best_position, relevance, reject_reason, reject_note, decided_at, notes, created_at, directory:directories!inner(id, site_key, name, type, type_source, status, blocked_reason, submit_url, cost_type, notes, authority, authority_status, spam_score, authority_checked_at)",
        )
        .eq("client_id", clientId)
        .order("created_at")
        .range(from, to),
    ),
    all((from, to) =>
      supabase
        .from("backlink_opportunity_hits")
        .select("opportunity_id, footprint_id, query, position, url, run_query:backlink_run_queries(target_id)")
        .eq("client_id", clientId)
        .order("id")
        .range(from, to),
    ),
    getRunState(clientId),
    supabase.from("clients").select("backlinks_target").eq("id", clientId).maybeSingle(),
    supabase.from("backlink_briefs").select("*").eq("client_id", clientId).maybeSingle(),
  ])

  const hitsBy = new Map<string, { list: PlaceHit[]; footprints: Set<string> }>()
  for (const h of hits) {
    const entry = hitsBy.get(h.opportunity_id) ?? { list: [], footprints: new Set<string>() }
    const rq = h.run_query as { target_id: string | null } | null
    entry.list.push({ query: h.query, position: h.position, url: h.url, targetId: rq?.target_id ?? null })
    entry.footprints.add(h.footprint_id ?? h.query)
    hitsBy.set(h.opportunity_id, entry)
  }

  const places: Place[] = opps.map((o) => {
    const d = o.directory as unknown as {
      id: string
      site_key: string
      name: string
      type: DirectoryType
      type_source: string
      status: "active" | "blocked"
      blocked_reason: string | null
      submit_url: string | null
      cost_type: string
      notes: string | null
      authority: number | null
      authority_status: string | null
      spam_score: number | null
      authority_checked_at: string | null
    }
    const h = hitsBy.get(o.id)
    const list = (h?.list ?? []).sort((a, b) => (a.position ?? 999) - (b.position ?? 999))
    const whatToDo = stepFor(o.what_to_do, d.type)
    const relevance = o.rule_score !== null ? Number(o.rule_score) : Number(o.relevance)
    return {
      id: o.id,
      status: o.status,
      filterReason: o.filter_reason as FilterReason | null,
      isCore: o.is_core,
      isLocal: o.is_local,
      name: d.name,
      site: displayHost(d.site_key),
      type: d.type,
      foundUrl: o.found_url,
      foundTitle: o.found_title,
      foundSnippet: o.found_snippet,
      bestPosition: o.best_position,
      relevance,
      score: scoreOf(relevance, d.authority, d.spam_score),
      authority: d.authority,
      authorityStatus: d.authority_status,
      spam: d.spam_score,
      checkedAt: d.authority_checked_at,
      hits: list,
      searches: h?.footprints.size ?? 0,
      targetIds: o.target_ids ?? [],
      source: (o.source ?? (o.is_core ? "core" : "search")) as Place["source"],
      matchedTopic: o.matched_topic,
      topicFit: o.topic_fit !== null ? Number(o.topic_fit) : null,
      aiFit: o.ai_fit,
      aiVerdict: o.ai_verdict,
      aiReason: o.ai_reason,
      whatToDo,
      cost: costOf(d.cost_type, whatToDo),
      countryFit: o.country_fit,
      matches: o.matches,
      shortlistRank: o.shortlist_rank,
      rejectReason: o.reject_reason,
      rejectNote: o.reject_note,
      decidedAt: o.decided_at,
      notes: o.notes,
      createdAt: o.created_at,
      directory: {
        id: d.id,
        status: d.status,
        blockedReason: d.blocked_reason,
        submitUrl: d.submit_url,
        costType: d.cost_type,
        notes: d.notes,
        typeSource: d.type_source,
      },
    }
  })
  places.sort(
    (a, b) =>
      (a.shortlistRank ?? 999) - (b.shortlistRank ?? 999) || b.score - a.score || a.name.localeCompare(b.name),
  )

  return { brief: snapshotOf(briefRow), places, run, target: client?.backlinks_target ?? 20 }
}

export async function getRunState(clientId: string): Promise<RunState> {
  const supabase = await createSupabaseServerClient()
  const [{ data: runs }, { data: done }, { data: quota }] = await Promise.all([
    supabase
      .from("backlink_runs")
      .select(
        "id, status, created_at, finished_at, queries_done, queries_total, cost_usd, error, counts, params",
      )
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("backlink_runs")
      .select("id, brief_version")
      .eq("client_id", clientId)
      .eq("status", "done")
      .order("created_at", { ascending: false })
      .limit(1),
    supabase.rpc("backlink_quota", { p_client_id: clientId }),
  ])
  const r = runs?.[0]
  const q = quota as Record<string, unknown> | null
  return {
    lastDone: done?.[0] ? { id: done[0].id, briefVersion: done[0].brief_version } : null,
    lastRun: r
      ? {
          id: r.id,
          status: r.status,
          createdAt: r.created_at,
          finishedAt: r.finished_at,
          queriesDone: r.queries_done,
          queriesTotal: r.queries_total,
          cost: Number(r.cost_usd),
          error: r.error,
          counts: (r.counts ?? {}) as Record<string, unknown>,
          params: (r.params ?? {}) as RunInfo["params"],
        }
      : null,
    quota: q
      ? {
          used: Number(q.used ?? 0),
          limit: Number(q.limit ?? 0),
          nextSearchAt: (q.next_search_at as string | null) ?? null,
          budgetProblem: (q.budget_problem as string | null) ?? null,
          access: (q.access as Quota["access"]) ?? "unknown",
          openRun: (q.open_run as Quota["openRun"]) ?? null,
          strengthRunning: Boolean(q.strength_running),
          targets: ((q.targets as Record<string, unknown>[] | null) ?? []).map((t) => ({
            id: String(t.id),
            label: String(t.label),
            kind: t.kind as Target["kind"],
            countryIso: String(t.country_iso),
            locationName: String(t.location_name),
            searchName: String(t.search_name),
            active: Boolean(t.active),
            lastSearchedAt: (t.last_searched_at as string | null) ?? null,
            searchableAt: (t.searchable_at as string | null) ?? null,
            places: Number(t.places ?? 0),
          })),
          perPlace: Number(q.per_place ?? 12),
          fixed: Number(q.fixed ?? 0),
          maxSearches: Number(q.max_searches ?? 60),
          briefVersion: q.brief_version === null || q.brief_version === undefined ? null : Number(q.brief_version),
          briefMissing: Array.isArray(q.brief_missing) ? (q.brief_missing as string[]) : [],
          aiBudgetProblem: (q.ai_budget_problem as string | null) ?? null,
        }
      : null,
  }
}
