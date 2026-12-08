import "server-only"

import { hasZernioApiKey } from "@/lib/env.server"
import { type GbpMetric, gbpPerformance, gbpSearchKeywords, gscSearchAnalytics } from "@/lib/zernio/analytics"
import { ZernioError } from "@/lib/zernio/client"

import type { GbpSection, GbpTotals, GscTotals, TrafficSection } from "../types"
import { type Db, hostOf, type MonthRange, reason, round, weekStart } from "./shared"

/**
 * Search Console and Business Profile numbers, read through Zernio when the report is made (they
 * aren't stored anywhere else, which is why the report freezes them).
 */

type Account = { id: string; zernio_account_id: string; platform: string; username: string | null; display_name: string | null; location_name: string | null }

export async function googleAccounts(db: Db, clientId: string) {
  const [accountsRes, settingsRes, clientRes] = await Promise.all([
    db
      .from("social_accounts")
      .select("id, zernio_account_id, platform, username, display_name, location_name, connected_at")
      .eq("client_id", clientId)
      .eq("status", "connected")
      .in("platform", ["googlesearchconsole", "googlebusiness"])
      .order("connected_at", { ascending: false }),
    db.from("rank_settings").select("gsc_account_id").eq("client_id", clientId).maybeSingle(),
    db.from("clients").select("website").eq("id", clientId).single(),
  ])
  const accounts = (accountsRes.data ?? []) as Account[]
  const gscAll = accounts.filter((a) => a.platform === "googlesearchconsole")
  const host = hostOf(clientRes.data?.website ?? null)
  const gsc =
    gscAll.find((a) => a.id === settingsRes.data?.gsc_account_id) ??
    gscAll.find((a) => host && `${a.username ?? ""} ${a.display_name ?? ""}`.toLowerCase().includes(host)) ??
    gscAll[0] ??
    null
  const gbp = accounts.find((a) => a.platform === "googlebusiness") ?? null
  return { gsc, gbp }
}

/** Why a Zernio read failed, for the team. True `connection` = show as "not connected". */
function zernioProblem(e: unknown): { connection: boolean; note: string } {
  if (e instanceof ZernioError) {
    if (e.status === 402)
      return {
        connection: true,
        note:
          e.code === "analytics_addon_required" || /analytics/i.test(e.message)
            ? "Turn on Zernio's Analytics add-on to read this."
            : "Zernio needs a payment method or a higher plan for this.",
      }
    if (e.status === 403 || e.status === 404)
      return { connection: true, note: "The Google connection needs reconnecting in Connections." }
    if (e.status === 429) return { connection: false, note: "Zernio was busy. Refresh the data to try again." }
    if (e.status === 0 || e.status >= 500)
      return { connection: false, note: "Zernio or Google didn't answer. Refresh the data to try again." }
  }
  return { connection: false, note: reason(e) }
}

function gscTotals(rows: { clicks: number; impressions: number; position: number }[]): GscTotals {
  const clicks = rows.reduce((a, r) => a + r.clicks, 0)
  const impressions = rows.reduce((a, r) => a + r.impressions, 0)
  const weighted = rows.reduce((a, r) => a + r.position * r.impressions, 0)
  return {
    clicks: Math.round(clicks),
    impressions: Math.round(impressions),
    ctr: impressions ? round((100 * clicks) / impressions, 1) : null,
    position: impressions ? round(weighted / impressions, 1) : null,
  }
}

export type TrafficResult = {
  section: TrafficSection
  /** Clicks per page URL in the month, for the content section. */
  pageClicks: Map<string, number>
}

export async function gatherTraffic(db: Db, clientId: string, r: MonthRange, gsc: Account | null): Promise<TrafficResult> {
  const base: TrafficSection = {
    state: "not_connected",
    note: "Search Console isn't connected. Connect it in Connections.",
    site: null,
    current: null,
    previous: null,
    weekly: [],
    pages: [],
    queries: [],
    analytics: "not_tracked",
  }
  const pageClicks = new Map<string, number>()
  if (!gsc) return { section: base, pageClicks }
  if (!hasZernioApiKey()) return { section: { ...base, note: "Zernio isn't set up on this server." }, pageClicks }

  const site = gsc.username ?? gsc.display_name
  try {
    const accountId = gsc.zernio_account_id
    const [days, prevDays, pages, queries] = await Promise.all([
      gscSearchAnalytics({ accountId, fromDate: r.from, toDate: r.to, dimensions: ["date"], maxRows: 40 }),
      gscSearchAnalytics({ accountId, fromDate: r.prev.from, toDate: r.prev.to, dimensions: ["date"], maxRows: 40 }),
      gscSearchAnalytics({ accountId, fromDate: r.from, toDate: r.to, dimensions: ["page"], maxRows: 1000 }),
      gscSearchAnalytics({ accountId, fromDate: r.from, toDate: r.to, dimensions: ["query"], maxRows: 25 }),
    ])

    const weeks = new Map<string, { clicks: number; impressions: number }>()
    for (const d of days.rows) {
      const date = d.keys[0]?.slice(0, 10)
      if (!date) continue
      const w = weekStart(date)
      const cur = weeks.get(w) ?? { clicks: 0, impressions: 0 }
      weeks.set(w, { clicks: cur.clicks + d.clicks, impressions: cur.impressions + d.impressions })
    }
    for (const p of pages.rows) if (p.keys[0]) pageClicks.set(p.keys[0], p.clicks)

    const current = gscTotals(days.rows)
    const section: TrafficSection = {
      state: days.rows.length ? "ok" : "no_data",
      note: days.rows.length ? null : "Search Console has no data for this month yet.",
      site,
      current,
      previous: prevDays.rows.length ? gscTotals(prevDays.rows) : null,
      weekly: [...weeks.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([week, v]) => ({ week, clicks: Math.round(v.clicks), impressions: Math.round(v.impressions) })),
      pages: [...pages.rows]
        .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
        .slice(0, 10)
        .map((p) => ({ url: (p.keys[0] ?? "").slice(0, 500), clicks: Math.round(p.clicks), impressions: Math.round(p.impressions) })),
      queries: [...queries.rows]
        .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
        .slice(0, 10)
        .map((q) => ({
          query: (q.keys[0] ?? "").slice(0, 200),
          clicks: Math.round(q.clicks),
          impressions: Math.round(q.impressions),
          position: round(q.position, 1),
        })),
      analytics: "not_tracked",
    }
    if (days.firstIncompleteDate && days.firstIncompleteDate <= r.to) {
      section.note = `Google's numbers are final up to ${days.firstIncompleteDate}. Refresh the data after that.`
    }
    return { section, pageClicks }
  } catch (e) {
    const p = zernioProblem(e)
    return { section: { ...base, state: p.connection ? "not_connected" : "failed", note: p.note, site }, pageClicks }
  }
}

const sum = (list: { value: number }[] | undefined) => (list ?? []).reduce((a, v) => a + v.value, 0)

function gbpTotals(m: Record<GbpMetric, { date: string; value: number }[]>): GbpTotals {
  return {
    viewsSearch: sum(m.BUSINESS_IMPRESSIONS_DESKTOP_SEARCH) + sum(m.BUSINESS_IMPRESSIONS_MOBILE_SEARCH),
    viewsMaps: sum(m.BUSINESS_IMPRESSIONS_DESKTOP_MAPS) + sum(m.BUSINESS_IMPRESSIONS_MOBILE_MAPS),
    calls: sum(m.CALL_CLICKS),
    websiteClicks: sum(m.WEBSITE_CLICKS),
    directions: sum(m.BUSINESS_DIRECTION_REQUESTS),
    conversations: sum(m.BUSINESS_CONVERSATIONS),
    bookings: sum(m.BUSINESS_BOOKINGS),
  }
}

export async function gatherGbp(
  db: Db,
  clientId: string,
  r: MonthRange,
  gbp: Account | null,
  extra: { mapPack: GbpSection["mapPack"] },
): Promise<GbpSection> {
  const { count: posts } = await db
    .from("content_post_targets")
    .select("id", { count: "exact", head: true })
    .eq("client_id", clientId)
    .eq("platform", "googlebusiness")
    .eq("status", "published")
    .gte("published_at", r.startTs)
    .lt("published_at", r.endTs)

  const base: GbpSection = {
    state: "not_connected",
    note: "The Google Business Profile isn't connected. Connect it in Connections.",
    profile: null,
    current: null,
    previous: null,
    weekly: [],
    searchTerms: [],
    posts: posts ?? 0,
    mapPack: extra.mapPack,
  }
  if (!gbp) return base
  if (!hasZernioApiKey()) return { ...base, note: "Zernio isn't set up on this server." }

  const profile = gbp.location_name ?? gbp.display_name ?? gbp.username
  try {
    const accountId = gbp.zernio_account_id
    const ym = r.month.slice(0, 7)
    const [cur, prev, terms] = await Promise.all([
      gbpPerformance({ accountId, fromDate: r.from, toDate: r.to }),
      gbpPerformance({ accountId, fromDate: r.prev.from, toDate: r.prev.to }),
      gbpSearchKeywords({ accountId, startMonth: ym, endMonth: ym, maxPages: 3 }).catch(() => []),
    ])
    const weeks = new Map<string, { calls: number; views: number }>()
    const add = (list: { date: string; value: number }[], key: "calls" | "views") => {
      for (const v of list) {
        if (v.date < r.from || v.date > r.to) continue
        const w = weekStart(v.date)
        const curW = weeks.get(w) ?? { calls: 0, views: 0 }
        curW[key] += v.value
        weeks.set(w, curW)
      }
    }
    add(cur.CALL_CLICKS, "calls")
    for (const k of [
      "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
      "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
      "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
      "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
    ] as const)
      add(cur[k], "views")

    const current = gbpTotals(cur)
    const any = Object.values(cur).some((l) => l.length > 0)
    return {
      ...base,
      state: any ? "ok" : "no_data",
      note: any ? null : "Google has no Business Profile numbers for this month yet.",
      profile,
      current,
      previous: Object.values(prev).some((l) => l.length > 0) ? gbpTotals(prev) : null,
      weekly: [...weeks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, v]) => ({ week, ...v })),
      searchTerms: [...terms]
        .sort((a, b) => b.impressions - a.impressions)
        .slice(0, 10)
        .map((t) => ({ term: t.keyword.slice(0, 200), impressions: t.belowThreshold ? null : t.impressions })),
    }
  } catch (e) {
    const p = zernioProblem(e)
    return { ...base, state: p.connection ? "not_connected" : "failed", note: p.note, profile }
  }
}
