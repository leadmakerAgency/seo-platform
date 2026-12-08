import "server-only"

import type { Bands, CheckSummary, RankEngine, RankingsSection, RankKeywordRow } from "../types"
import { type Db, type MonthRange, round } from "./shared"

const ENGINES: RankEngine[] = ["google", "bing", "google_maps"]

type Check = { id: string; engine: RankEngine; checked_at: string }
type Rank = {
  check_id: string
  keyword_id: string
  position: number | null
  local_pack_position: number | null
  in_ai_overview: boolean | null
}

export type RankingsResult = {
  section: RankingsSection
  /** Keywords in Google's map pack at the end of the month, for the Business Profile section. */
  mapPack: { keyword: string; position: number }[]
  /** Google position at the end of the month per keyword id, for the content section. */
  googleEnd: Map<string, number | null>
}

function summarize(check: Check, ranks: Rank[]): CheckSummary {
  const bands: Bands = { top3: 0, top10: 0, top20: 0, top50: 0, top100: 0, notRanked: 0 }
  const found: number[] = []
  let pack = 0
  let aio = 0
  for (const r of ranks) {
    const p = r.position
    if (p === null || p <= 0) bands.notRanked++
    else {
      found.push(p)
      if (p <= 3) bands.top3++
      else if (p <= 10) bands.top10++
      else if (p <= 20) bands.top20++
      else if (p <= 50) bands.top50++
      else bands.top100++
    }
    if (r.local_pack_position !== null) pack++
    if (r.in_ai_overview) aio++
  }
  return {
    checkedAt: check.checked_at,
    keywords: ranks.length,
    bands,
    avgPosition: found.length ? round(found.reduce((a, b) => a + b, 0) / found.length) : null,
    inLocalPack: pack,
    inAiOverview: aio,
  }
}

/**
 * Positions at the start and end of the month from full weekly checks (never a partial check).
 * Start: the last full check before the 1st, or the month's first check for a new client. End:
 * the last full check in the month.
 */
export async function gatherRankings(db: Db, clientId: string, r: MonthRange): Promise<RankingsResult> {
  const empty = { mapPack: [], googleEnd: new Map<string, number | null>() }
  const [checksRes, keywordsRes, settingsRes] = await Promise.all([
    db
      .from("rank_checks")
      .select("id, engine, checked_at")
      .eq("client_id", clientId)
      .eq("status", "done")
      .eq("scope", "full")
      .not("checked_at", "is", null)
      .lt("checked_at", r.endTs)
      .order("checked_at", { ascending: false })
      .limit(300),
    db.from("keywords").select("id, phrase, tracked, archived_at").eq("client_id", clientId),
    db.from("rank_settings").select("location_code, country_location_code").eq("client_id", clientId).maybeSingle(),
  ])
  if (checksRes.error) throw new Error(`Could not read ranking checks: ${checksRes.error.message}`)
  if (keywordsRes.error) throw new Error(`Could not read keywords: ${keywordsRes.error.message}`)

  const keywords = keywordsRes.data ?? []
  const tracked = keywords.filter((k) => k.tracked && !k.archived_at).length
  const checks = (checksRes.data ?? []) as Check[]

  const picked: Partial<Record<RankEngine, { start: Check | null; end: Check | null }>> = {}
  for (const engine of ENGINES) {
    const list = checks.filter((c) => c.engine === engine) // newest first
    const inMonth = list.filter((c) => c.checked_at >= r.startTs)
    const end = inMonth[0] ?? null
    if (!end) continue
    const start = list.find((c) => c.checked_at < r.startTs) ?? inMonth[inMonth.length - 1] ?? null
    picked[engine] = { start, end }
  }
  const ids = [
    ...new Set(
      Object.values(picked).flatMap((p) => [p?.start?.id, p?.end?.id].filter((x): x is string => Boolean(x))),
    ),
  ]
  if (ids.length === 0) {
    return {
      ...empty,
      section: {
        state: "no_data",
        note: tracked ? "No full ranking check finished this month." : "No keywords are tracked yet.",
        tracked,
        engines: {},
        keywords: [],
      },
    }
  }

  const ranks: Rank[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("keyword_ranks")
      .select("check_id, keyword_id, position, local_pack_position, in_ai_overview")
      .in("check_id", ids)
      .order("check_id")
      .order("keyword_id")
      .range(from, from + 999)
    if (error) throw new Error(`Could not read keyword positions: ${error.message}`)
    ranks.push(...((data ?? []) as Rank[]))
    if (!data || data.length < 1000) break
  }
  const byCheck = new Map<string, Rank[]>()
  for (const k of ranks) byCheck.set(k.check_id, [...(byCheck.get(k.check_id) ?? []), k])
  const pos = (check: Check | null | undefined, keywordId: string) =>
    check ? (byCheck.get(check.id)?.find((x) => x.keyword_id === keywordId) ?? null) : null

  const engines: RankingsSection["engines"] = {}
  for (const engine of ENGINES) {
    const p = picked[engine]
    if (!p) continue
    engines[engine] = {
      start: p.start && p.start.id !== p.end?.id ? summarize(p.start, byCheck.get(p.start.id) ?? []) : null,
      end: p.end ? summarize(p.end, byCheck.get(p.end.id) ?? []) : null,
    }
  }

  // The keyword table: every keyword in an end-of-month check.
  const phraseOf = new Map(keywords.map((k) => [k.id, k.phrase]))
  const inEnd = new Set(
    ENGINES.flatMap((e) => (picked[e]?.end ? (byCheck.get(picked[e]!.end!.id) ?? []).map((x) => x.keyword_id) : [])),
  )
  const phrases = [...inEnd].map((id) => phraseOf.get(id)).filter((p): p is string => Boolean(p))
  const s = settingsRes.data
  const volume = new Map<string, number | null>()
  if (phrases.length && s) {
    const { data: metrics } = await db
      .from("keyword_metrics")
      .select("keyword_norm, source, location_code, search_volume")
      .in("keyword_norm", phrases.slice(0, 500))
    for (const m of metrics ?? []) {
      if (m.source === "google_ads" && m.location_code === s.location_code) volume.set(m.keyword_norm, m.search_volume)
    }
    for (const m of metrics ?? []) {
      if (m.source === "labs" && m.location_code === s.country_location_code && !volume.has(m.keyword_norm))
        volume.set(m.keyword_norm, m.search_volume)
    }
  }

  const g = picked.google
  const googleEnd = new Map<string, number | null>()
  const mapPack: RankingsResult["mapPack"] = []
  const rows: RankKeywordRow[] = []
  for (const id of inEnd) {
    const phrase = phraseOf.get(id)
    if (!phrase) continue
    const gEnd = pos(g?.end, id)
    const positionOf = (x: Rank | null) => (x?.position && x.position > 0 ? x.position : null)
    googleEnd.set(id, positionOf(gEnd))
    if (gEnd?.local_pack_position) mapPack.push({ keyword: phrase, position: gEnd.local_pack_position })
    rows.push({
      keyword: phrase,
      googleStart: g?.start && g.start.id !== g.end?.id ? positionOf(pos(g.start, id)) : null,
      googleEnd: positionOf(gEnd),
      bing: positionOf(pos(picked.bing?.end, id)),
      maps: positionOf(pos(picked.google_maps?.end, id)),
      volume: volume.get(phrase) ?? null,
    })
  }
  rows.sort(
    (a, b) =>
      (a.googleEnd ?? 999) - (b.googleEnd ?? 999) || (b.volume ?? -1) - (a.volume ?? -1) || a.keyword.localeCompare(b.keyword),
  )
  mapPack.sort((a, b) => a.position - b.position || a.keyword.localeCompare(b.keyword))

  return {
    section: { state: "ok", tracked, engines, keywords: rows.slice(0, 60) },
    mapPack: mapPack.slice(0, 20),
    googleEnd,
  }
}
