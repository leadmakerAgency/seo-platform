import { addDays } from "@/lib/dates"
import { LINK_LABELS } from "./check-view"
import type { ReportLink } from "./sheet"
import { ON_TOPIC_SHARE } from "./week"

/**
 * How good a list of links is, for our team and the outside company apart (plan 13, Phase 11). Only
 * clear answers are counted: a link the checker couldn't read, or a site nobody judged, is "not known"
 * and never makes a number better or worse. Pure.
 */

/** A link is judged on staying online after this many days. */
export const STAYS_DAYS = 28

export const MEASURES = ["stays", "clickable", "google", "topic"] as const
export type Measure = (typeof MEASURES)[number]

export const MEASURE_META: Record<Measure, { label: string; means: string; goal: number }> = {
  stays: { label: "Still online after 4 weeks", means: "Links at least 4 weeks old whose page still opens", goal: 0.95 },
  clickable: { label: "Clickable link to the client", means: "People can click through, not only read the name", goal: 0.9 },
  google: { label: "Not hidden from Google", means: "The page doesn't ask Google to leave it out", goal: 0.85 },
  topic: { label: "On-topic sites", means: "The site is about the client's subject", goal: ON_TOPIC_SHARE },
}

export type Score = {
  good: number
  /** Links with a clear answer. */
  of: number
  /** Links without one. */
  unknown: number
}
export type Quality = {
  links: number
  scores: Record<Measure, Score>
  /** Average minutes per link, over the links that have them. */
  minutes: number | null
  timed: number
  /** The first day a link can be judged on staying online, while none is old enough. */
  staysFrom: string | null
}

/** True or false when it's clear, null when it isn't. */
const ANSWERS: Record<Measure, (l: ReportLink) => boolean | null> = {
  stays: (l) => {
    if (l.gone) return false
    if (l.pageState === "open") return true
    // One missing look is never "gone" (links/check-links.ts).
    if (l.pageState === "gone") return l.checkFails >= 2 ? false : null
    return l.confirmedAt ? true : null
  },
  clickable: (l) => {
    if (l.pageState === "open" && l.linkState && LINK_LABELS[l.linkState]) return true
    if (l.confirmedAt) return true
    if (l.pageState === "open" && (l.linkState === "text_only" || l.linkState === "not_found")) return false
    return null
  },
  google: (l) => (l.pageState === "open" ? l.indexable : null),
  topic: (l) => l.onTopic,
}

/** One-time listings are left out: they are another kind of work, and only our team makes them. */
export function qualityOf(all: ReportLink[], madeBy: ReportLink["madeBy"], today: string): Quality {
  const links = all.filter((l) => l.source === "post" && l.madeBy === madeBy)
  const live = links.filter((l) => !l.gone)
  const old = links.filter((l) => l.liveOn <= addDays(today, -STAYS_DAYS))
  const score = (m: Measure): Score => {
    const answers = (m === "stays" ? old : live).map(ANSWERS[m])
    const good = answers.filter((a) => a === true).length
    const of = good + answers.filter((a) => a === false).length
    return { good, of, unknown: answers.length - of }
  }
  const times = links.flatMap((l) => l.minutes ?? [])
  const first = links.map((l) => l.liveOn).sort()[0]
  return {
    links: links.length,
    scores: { stays: score("stays"), clickable: score("clickable"), google: score("google"), topic: score("topic") },
    minutes: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    timed: times.length,
    staysFrom: old.length === 0 && first ? addDays(first, STAYS_DAYS) : null,
  }
}

/** Rounded down, so 94.9% never reads as a goal of 95% that was reached. */
export const percentOf = (s: Score) => (s.of === 0 ? null : Math.floor((s.good / s.of) * 100 + 1e-9))
export const reached = (m: Measure, s: Score) => (s.of === 0 ? null : s.good / s.of >= MEASURE_META[m].goal)
