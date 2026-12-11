import { daysInMonth } from "@/lib/dates"

import type { CostsMonth } from "./types"

/**
 * Where the month is heading: what's billed per use (DataForSEO, Claude, paid links, Zernio, which
 * bills per day) at this month's daily pace, plus the fixed bills in full. `today` is YYYY-MM-DD
 * (agency time) inside the month. Returns null in the first day, when a pace means little.
 */
export function forecast(data: CostsMonth, today: string): number | null {
  const day = Number(today.slice(8, 10))
  if (!Number.isFinite(day) || day < 2) return null
  const t = data.totals
  const used = t.dfs + t.ai + t.links + t.zernio
  return (used / day) * daysInMonth(data.month) + t.fixed
}
