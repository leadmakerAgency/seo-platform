import "server-only"

import { getWeeklySummary } from "@/features/backlinks/links/summary"
import type { ClientHealth } from "@/features/clients/constants"
import { formatLocation } from "@/lib/format"
import { ilikePattern } from "@/lib/search"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { DASHBOARD_PAGE_SIZE, type DashboardParams } from "./search-params"

export type HealthCounts = Record<ClientHealth | "all", number>

export async function getHealthCounts(): Promise<HealthCounts> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("client_health_counts")
  if (error) throw new Error(`Could not load client health: ${error.message}`)

  const counts: HealthCounts = { all: 0, on_track: 0, needs_look: 0, action_needed: 0 }
  for (const row of data ?? []) {
    counts[row.health] = row.total
    counts.all += row.total
  }
  return counts
}

export type OpenAlert = {
  id: string
  severity: "needs_look" | "action_needed"
  title: string
  detail: string | null
  actionLabel: string | null
  actionHref: string | null
  createdAt: string
  client: { slug: string; name: string } | null
}

/** Newest unresolved alerts, most severe first. */
export async function getOpenAlerts(limit = 5): Promise<{ alerts: OpenAlert[]; total: number }> {
  const supabase = await createSupabaseServerClient()
  const { data, count, error } = await supabase
    .from("alerts")
    .select(
      "id, severity, title, detail, action_label, action_href, created_at, client:clients(slug, name, delete_after)",
      { count: "exact" },
    )
    .is("resolved_at", null)
    .order("severity", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw new Error(`Could not load alerts: ${error.message}`)

  // Clients being deleted are hidden (docs/plans/client-delete.md).
  const live = (data ?? []).filter((a) => !a.client?.delete_after)
  return {
    total: Math.max(0, (count ?? 0) - ((data ?? []).length - live.length)),
    alerts: live.map((a) => ({
      id: a.id,
      severity: a.severity,
      title: a.title,
      detail: a.detail,
      actionLabel: a.action_label,
      actionHref: a.action_href,
      createdAt: a.created_at,
      client: a.client ? { slug: a.client.slug, name: a.client.name } : null,
    })),
  }
}

export type ClientRow = {
  id: string
  slug: string
  name: string
  website: string | null
  /** clients.avatar_path: the profile picture, or null for the initials. */
  avatarPath: string | null
  location: string
  industry: string | null
  health: ClientHealth
  stage: "onboarding" | "active" | "paused" | "churned"
  owner: { id: string; name: string } | null
  plan: { keywords: number; backlinks: number; articles: number }
  /** This month's backlinks and articles (from the Overview's month progress). */
  progress: Partial<
    Record<"backlinks" | "articles", { done: number; target: number; behind: boolean }>
  >
  /** This week's backlinks that come every week, or null without a goal and without links. */
  weeklyLinks: { done: number; target: number; behind: boolean } | null
  /** The home location's latest full Google check; `others` = other live locations checked. */
  googleTop10: { top10: number; keywords: number; others: number } | null
  createdAt: string
}

/** One page of the client list, filtered and sorted on the server. */
export async function getClientsPage(
  params: DashboardParams,
  currentMemberId: string,
): Promise<{ rows: ClientRow[]; total: number }> {
  const supabase = await createSupabaseServerClient()
  let query = supabase
    .from("clients")
    .select(
      "id, slug, name, website, avatar_path, city, region, country_code, industry, health, stage, keywords_target, backlinks_target, articles_target, created_at, owner:team_members!clients_owner_id_fkey(id, full_name, email)",
      { count: "exact" },
    )
    .is("delete_after", null)

  // Behind on weekly links is worked out per client, so the list is narrowed to those clients.
  if (params.weekly === "behind")
    query = query.in("id", (await getWeeklySummary(null)).filter((w) => w.behind).map((w) => w.clientId))

  const pattern = ilikePattern(params.q)
  if (pattern) {
    query = query.or(`name.ilike.${pattern},city.ilike.${pattern},website.ilike.${pattern}`)
  }
  if (params.health) query = query.eq("health", params.health)
  if (params.country) query = query.eq("country_code", params.country)
  if (params.owner === "me") query = query.eq("owner_id", currentMemberId)

  if (params.sort === "name") {
    query = query.order("name")
  } else if (params.sort === "newest") {
    query = query.order("created_at", { ascending: false })
  } else {
    // Enum order is on_track < needs_look < action_needed, so desc = most urgent first.
    query = query.order("health", { ascending: false }).order("name")
  }

  const from = (params.page - 1) * DASHBOARD_PAGE_SIZE
  const { data, count, error } = await query.range(from, from + DASHBOARD_PAGE_SIZE - 1)
  if (error) throw new Error(`Could not load clients: ${error.message}`)

  // One call each for the whole page: this month's backlinks and articles, and this week's links.
  const progress = new Map<string, ClientRow["progress"]>()
  const weekly = new Map<string, ClientRow["weeklyLinks"]>()
  if (data?.length) {
    const ids = data.map((c) => c.id)
    const [{ data: summary }, weeks] = await Promise.all([
      supabase.rpc("month_progress_summary", { p_client_ids: ids }),
      getWeeklySummary(ids),
    ])
    for (const w of weeks)
      if (w.target > 0 || w.done > 0) weekly.set(w.clientId, { done: w.done, target: w.target, behind: w.behind })
    for (const s of summary ?? []) {
      if (s.kind !== "backlinks" && s.kind !== "articles") continue
      const entry = progress.get(s.client_id) ?? {}
      entry[s.kind] = { done: s.done, target: s.target, behind: s.status === "behind" }
      progress.set(s.client_id, entry)
    }
  }

  // Latest full Google check of each client's home location (its summary has the top-10
  // count), and how many other locations are checked.
  const top10 = new Map<string, ClientRow["googleTop10"]>()
  if (data?.length) {
    const ids = data.map((c) => c.id)
    const [{ data: checks }, { data: markets }] = await Promise.all([
      supabase
        .from("rank_checks")
        .select("client_id, market_id, summary, checked_at")
        .in("client_id", ids)
        .eq("engine", "google")
        .eq("scope", "full")
        .eq("status", "done")
        .gte("checked_at", new Date(Date.now() - 45 * 86_400_000).toISOString())
        .order("checked_at", { ascending: false })
        .limit(1000),
      supabase.from("rank_markets").select("id, client_id, is_home").in("client_id", ids).is("archived_at", null),
    ])
    const home = new Map<string, string>()
    const others = new Map<string, number>()
    for (const m of markets ?? []) {
      if (m.is_home) home.set(m.client_id, m.id)
      else others.set(m.client_id, (others.get(m.client_id) ?? 0) + 1)
    }
    for (const c of checks ?? []) {
      if (top10.has(c.client_id)) continue
      const h = home.get(c.client_id)
      if (c.market_id && h && c.market_id !== h) continue
      const s = (c.summary ?? {}) as { top10?: number; keywords?: number }
      if (typeof s.keywords === "number")
        top10.set(c.client_id, { top10: s.top10 ?? 0, keywords: s.keywords, others: others.get(c.client_id) ?? 0 })
    }
  }

  return {
    total: count ?? 0,
    rows: (data ?? []).map((c) => ({
      progress: progress.get(c.id) ?? {},
      weeklyLinks: weekly.get(c.id) ?? null,
      googleTop10: top10.get(c.id) ?? null,
      id: c.id,
      slug: c.slug,
      name: c.name,
      website: c.website,
      avatarPath: c.avatar_path,
      location: formatLocation(c.city, c.region, c.country_code),
      industry: c.industry,
      health: c.health,
      stage: c.stage,
      owner: c.owner
        ? { id: c.owner.id, name: c.owner.full_name || c.owner.email.split("@")[0] }
        : null,
      plan: {
        keywords: c.keywords_target,
        backlinks: c.backlinks_target,
        articles: c.articles_target,
      },
      createdAt: c.created_at,
    })),
  }
}
