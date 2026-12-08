import "server-only"

import { placeLabel } from "@/features/rankings/place-names"
import { addMonths, formatMonth } from "@/lib/dates"

import { REPORT_DATA_VERSION, type RankingsMarketBlock, type ReportData } from "../types"
import { gatherAi } from "./ai"
import { gatherGbp, gatherTraffic, googleAccounts } from "./google"
import { gatherRankings, type RankingsResult, type ReportMarket, reportMarkets } from "./rankings"
import { type Db, monthRange, reason } from "./shared"
import {
  gatherBacklinks,
  gatherClient,
  gatherContent,
  gatherNext,
  gatherReviews,
  gatherSocial,
  gatherWork,
} from "./stored"

/** A section that couldn't be read: its empty shape, marked failed with the reason (team only). */
async function safe<T extends { state: string; note?: string | null }>(empty: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (e) {
    console.error("[reports] section failed", e)
    return { ...empty, state: "failed", note: reason(e) }
  }
}

/**
 * Reads everything the report shows for one client and month (service client: it runs in the
 * background job). One failing source never fails the report; only the client itself must load.
 */
export async function gatherReport(db: Db, clientId: string, month: string): Promise<ReportData> {
  const r = monthRange(month)
  const client = await gatherClient(db, clientId, month)
  const { gsc, gbp } = await googleAccounts(db, clientId)

  const rankingsEmpty: RankingsResult = {
    section: { state: "failed", tracked: 0, engines: {}, keywords: [] },
    mapPack: [],
    googleEnd: new Map(),
  }
  // Rankings: the home location in the section itself, one block per other location.
  let markets: ReportMarket[] = []
  try {
    markets = await reportMarkets(db, clientId, r)
  } catch (e) {
    console.error("[reports] search locations failed", e)
  }
  const home = markets.find((m) => m.isHome) ?? null
  let rankings: RankingsResult
  try {
    rankings = await gatherRankings(db, clientId, r, home)
  } catch (e) {
    console.error("[reports] rankings failed", e)
    rankings = { ...rankingsEmpty, section: { ...rankingsEmpty.section, note: reason(e) } }
  }
  const others: RankingsMarketBlock[] = []
  for (const m of markets.filter((x) => !x.isHome)) {
    const place = placeLabel(m.locationName)
    try {
      const { section } = await gatherRankings(db, clientId, r, m)
      if (m.live || section.state === "ok") others.push({ ...section, place })
    } catch (e) {
      console.error("[reports] rankings for a location failed", e)
      others.push({ ...rankingsEmpty.section, note: reason(e), place })
    }
  }
  const rankingsSection =
    others.length && home ? { ...rankings.section, place: placeLabel(home.locationName), markets: others } : rankings.section

  const trafficEmpty = {
    state: "failed" as const,
    site: null,
    current: null,
    previous: null,
    weekly: [],
    pages: [],
    queries: [],
    analytics: "not_tracked" as const,
  }
  const [traffic, gbpSection, ai, backlinks, social, reviews, work, next] = await Promise.all([
    gatherTraffic(db, clientId, r, gsc).catch((e) => ({ section: { ...trafficEmpty, note: reason(e) }, pageClicks: null })),
    safe(
      { state: "failed", profile: null, current: null, previous: null, weekly: [], searchTerms: [], posts: 0, mapPack: rankings.mapPack },
      () => gatherGbp(db, clientId, r, gbp, { mapPack: rankings.mapPack }),
    ),
    safe(
      { state: "failed", answers: 0, visibility: null, prevVisibility: null, position: null, byModel: [], questions: [], sources: [], fixes: [] },
      () => gatherAi(db, clientId, r),
    ),
    safe({ state: "failed", live: 0, target: null, submitted: 0, totalLive: 0, rows: [] }, () => gatherBacklinks(db, clientId, r)),
    safe({ state: "failed", channels: [], reach: "not_tracked" }, () => gatherSocial(db, clientId, r)),
    safe(
      {
        state: "failed",
        newReviews: 0,
        newAverage: null,
        ratingStart: null,
        ratingEnd: null,
        total: 0,
        replied: 0,
        requestsSent: 0,
        requestsOpened: 0,
        requestsRated: 0,
        googleClicks: 0,
        feedback: 0,
        feedbackHandled: 0,
      },
      () => gatherReviews(db, clientId, r),
    ),
    safe({ state: "failed", progress: [], items: [] }, () => gatherWork(db, clientId, r)),
    safe({ state: "failed", month: formatMonth(addMonths(month, 1), true), targets: [] }, () => gatherNext(db, clientId, r)),
  ])
  const content = await safe({ state: "failed", articles: [] }, () =>
    gatherContent(db, clientId, r, {
      googleEnd: rankings.googleEnd,
      pageClicks: traffic.section.state === "ok" ? traffic.pageClicks : null,
    }),
  )

  return {
    version: REPORT_DATA_VERSION,
    month,
    madeAt: new Date().toISOString(),
    client,
    rankings: rankingsSection,
    gbp: gbpSection,
    ai,
    traffic: traffic.section,
    backlinks,
    content,
    social,
    reviews,
    work,
    next,
  }
}
