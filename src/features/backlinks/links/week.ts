import { addDays } from "@/lib/dates"
import type { PostStatus } from "./constants"

/** The Weekly work list: weeks run Monday to Sunday, like the database's private.week_start. Pure. */

/** At least this share of a week's posts should be on sites about the client's subject (plan 13, 4.5). */
export const ON_TOPIC_SHARE = 0.6

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The Monday of the week a day is in. */
export function weekStart(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return addDays(iso, dow === 0 ? -6 : 1 - dow)
}

/** ?week= from the URL, moved to its Monday; the current week when it isn't a real date. */
export function weekFrom(raw: string | undefined, today: string): string {
  if (!raw || !DAY.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return weekStart(today)
  return weekStart(raw)
}

const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
const at = (iso: string) => new Date(`${iso}T00:00:00Z`)
/** "Dec 28 – Jan 3" */
export const weekLabel = (monday: string) => `${short.format(at(monday))} – ${short.format(at(addDays(monday, 6)))}`

type PostLike = { siteId: string | null; status: PostStatus; weekStart: string; liveOn: string | null }

/** When each site was last posted on (live or since gone). */
export function lastPosted(posts: PostLike[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const p of posts) {
    if (!p.siteId || !p.liveOn) continue
    const have = out.get(p.siteId)
    if (!have || p.liveOn > have) out.set(p.siteId, p.liveOn)
  }
  return out
}

/** The first day a new post fits the site's gap. A past date means today is fine. */
export const nextPossible = (last: string | undefined, gapDays: number) => (last ? addDays(last, gapDays) : null)

/**
 * Whether the site's gap allows a post in this week, and from which day. Other weeks only: how often
 * a site may be used inside one week is max_per_week. An unfinished line counts from its Monday.
 */
export function firstFit(
  site: { id: string; minGapDays: number },
  week: string,
  posts: (PostLike & { id: string })[],
  selfId: string | null,
): { ok: boolean; from: string | null } {
  let from: string | null = null
  for (const p of posts) {
    if (p.siteId !== site.id || p.id === selfId || p.status === "skipped" || p.weekStart === week) continue
    if (p.weekStart > week) {
      // A post is already planned later: this one must leave the gap before it.
      if (addDays(week, site.minGapDays) > addDays(p.weekStart, 6)) return { ok: false, from: null }
      continue
    }
    const next = addDays(p.liveOn ?? p.weekStart, site.minGapDays)
    if (!from || next > from) from = next
  }
  return { ok: !from || from <= addDays(week, 6), from: from && from > week ? from : null }
}

/** Reasons to wait before posting there this week; a person can still go on. */
export function timingWarnings(
  site: { id: string; minGapDays: number; maxPerWeek: number },
  week: string,
  posts: (PostLike & { id: string })[],
  /** The line being edited doesn't count against itself. */
  selfId: string | null,
): string[] {
  const others = posts.filter((p) => p.siteId === site.id && p.id !== selfId && p.status !== "skipped")
  const out: string[] = []
  const same = others.filter((p) => p.weekStart === week).length
  if (same >= site.maxPerWeek)
    out.push(
      `Already ${same} ${same === 1 ? "post" : "posts"} there this week; this site is set to ${site.maxPerWeek} a week.`,
    )
  const next = nextPossible(lastPosted(others.filter((p) => p.weekStart !== week)).get(site.id), site.minGapDays)
  if (next && next > addDays(week, 6)) out.push(`Too soon: the next post there fits from ${short.format(at(next))}.`)
  return out
}

export type WeekMix = { done: number; lines: number; onTopic: number; low: boolean }

/** The week in numbers. The mix counts planned lines too, so it warns before the work is done. */
export function weekMix(posts: { status: PostStatus; counted: boolean; onTopic: boolean }[]): WeekMix {
  const lines = posts.filter((p) => p.status !== "skipped" && p.status !== "gone")
  const onTopic = lines.filter((p) => p.onTopic).length
  return {
    done: posts.filter((p) => p.counted).length,
    lines: lines.length,
    onTopic,
    low: lines.length > 0 && onTopic / lines.length < ON_TOPIC_SHARE,
  }
}
