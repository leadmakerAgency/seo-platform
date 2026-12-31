import { byRelevance } from "../relevance"

/**
 * How One-time finds of an AI search are ordered (plan 13, Phase 4): relevance is a gate and most
 * of the number; the other tests and the bonuses can't lift a weakly related site. Pure.
 */

export type ScoreInput = {
  /** 1–5 after relevance.ts judge(). */
  relevance: number
  real: number
  reachable: number
  worthIt: number
  foundBy: string[]
  /** Claude's estimate from the page, 1–5. */
  authority: number | null
  flags: string[]
  pageOk: boolean
  paidOnly: boolean
  /** Competitor backlinks: how many competitors it links to, and whether the client can copy it. */
  shared: number
  followed: boolean
  linksGone: boolean
  hardToCopy: boolean
}

const BONUS_MAX = 15

/** 0–100. Under 3 for relevance never passes 30. */
export function aiFit(p: ScoreInput): number {
  const base = p.relevance * 12 + ((p.real + p.reachable + p.worthIt) / 15) * 25
  let bonus = 0
  if (p.foundBy.length >= 2) bonus += 6
  if (p.foundBy.includes("competitor_footprint") || p.foundBy.includes("ranking")) bonus += 3
  if (p.authority && p.authority > 3) bonus += (p.authority - 3) * 3
  // The more competitors a site links to, the more it matters.
  bonus += p.shared >= 4 ? 12 : p.shared === 3 ? 8 : p.shared === 2 ? 4 : 0
  if (p.followed) bonus += 2
  let minus = 0
  if (p.authority && p.authority < 3) minus += (3 - p.authority) * 3
  if (p.flags.includes("link_farm") || p.flags.includes("sells_posts")) minus += 25
  if (p.paidOnly || p.flags.includes("paid_only")) minus += 15
  if (p.flags.includes("thin")) minus += 5
  if (!p.pageOk) minus += 5
  if (p.hardToCopy) minus += 10
  if (p.linksGone) minus += 8
  const fit = Math.max(0, Math.min(100, Math.round(base + Math.min(BONUS_MAX, bonus) - minus)))
  return p.relevance < 3 ? Math.min(30, fit) : fit
}

export type Pickable = {
  verdict: string | null
  /** 1–5; null when nobody judged it. */
  relevance: number | null
  fit: number | null
  thinList: boolean
  links: string | null
}

/** Can it be in the top list at all? Relevance decides first, nothing makes up for it. */
export const inTopList = (p: Pickable) =>
  p.verdict === "keep" &&
  p.relevance !== null &&
  p.relevance >= 3 &&
  !p.thinList &&
  p.links !== "weekly"

/** Relevance first, then the editor's place in the list (or the number). */
export function byPick(a: { relevance: number; rank: number }, b: { relevance: number; rank: number }) {
  return byRelevance(
    { fit: a.relevance, doable: 0, score: -a.rank, spam: null },
    { fit: b.relevance, doable: 0, score: -b.rank, spam: null },
  )
}
