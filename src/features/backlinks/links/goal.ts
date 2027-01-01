import { addDays } from "@/lib/dates"
import { weekFrom, weekStart } from "./week"

/**
 * The weekly goal (plan 13, Phase 9). One-time and weekly links share the client's one monthly
 * number (D3); the weekly goal is the part of it that comes every week. Pure.
 */

/** clients.weekly_links_target allows 0 to 50; 0 means the client has no weekly goal. */
export const MAX_WEEKLY_LINKS = 50

/** Under the field in Edit details: what this many links a week comes to, next to the monthly target. */
export function weeklyGoalHint(perWeek: number, monthTarget: number): string {
  if (!Number.isInteger(perWeek) || perWeek < 0 || perWeek > MAX_WEEKLY_LINKS) return ""
  if (perWeek === 0) return "0 means this client has no weekly goal."
  const [low, high] = [perWeek * 4, perWeek * 5]
  const about = `${perWeek} a week is about ${low} to ${high} a month`
  if (!Number.isInteger(monthTarget) || monthTarget <= 0) return `${about}. Set the monthly Backlinks target too: weekly links count toward it.`
  if (high <= monthTarget) return `${about}, inside your target of ${monthTarget}.`
  if (low <= monthTarget) return `${about}, so they can fill your whole target of ${monthTarget}.`
  return `${about}, more than your target of ${monthTarget}. Raise Backlinks or plan fewer a week.`
}

/** "3 of 5", or only the count without a goal. */
export const ofGoal = (done: number, target: number) => (target > 0 ? `${done} of ${target}` : String(done))

/** The weeks the Weekly links page can show: this one and every week before it. */
export function weekPages(raw: string | undefined, today: string): { week: string; prev: string; next: string | null; current: boolean } {
  const now = weekStart(today)
  const asked = weekFrom(raw, today)
  const week = asked > now ? now : asked
  return { week, prev: addDays(week, -7), next: week < now ? addDays(week, 7) : null, current: week === now }
}

type Row = { target: number; done: number; planned: number; behind: boolean; gone: number; toCheck: number; name: string }

/** Clients with weekly work, the ones that are behind first, and how many have no goal yet. */
export function splitGoals<T extends Row>(rows: T[]): { shown: T[]; without: T[]; behind: number; done: number; target: number } {
  const works = (r: T) => r.target > 0 || r.done > 0 || r.planned > 0 || r.gone > 0 || r.toCheck > 0
  const shown = rows.filter(works).sort((a, b) => Number(b.behind) - Number(a.behind) || a.name.localeCompare(b.name))
  const goals = shown.filter((r) => r.target > 0)
  return {
    shown,
    without: rows.filter((r) => !works(r)),
    behind: shown.filter((r) => r.behind).length,
    // Above the goal at one client doesn't make up for another one.
    done: goals.reduce((n, r) => n + Math.min(r.done, r.target), 0),
    target: goals.reduce((n, r) => n + r.target, 0),
  }
}
