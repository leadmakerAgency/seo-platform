import Link from "next/link"

import { agencyMonth, formatMonth } from "@/lib/dates"
import { clientHref } from "@/lib/navigation"
import { cn } from "@/lib/utils"
import { linksHref, reportHref } from "../../components/mode-tabs"
import { ofGoal } from "../goal"
import { getWeeklySummary, type WeeklySummary } from "../summary"

/**
 * "This month 14 of 25 · Weekly 10 · One-time 4" and "This week 3 of 5", on the Backlinks page and
 * the client's Overview. `month` (first day) shows another month, without the week.
 */
export async function GoalLine({ clientId, month }: { clientId: string; month?: string }) {
  const [row] = await getWeeklySummary([clientId], month)
  return row ? <GoalLineView row={row} currentMonth={agencyMonth()} /> : null
}

export function GoalLineView({ row: r, currentMonth }: { row: WeeklySummary; currentMonth: string }) {
  const base = clientHref(r.slug, "backlinks")
  const current = r.month === currentMonth
  const nothing = !r.monthTarget && !r.monthDone && !r.target && !r.done
  if (nothing) return null
  return (
    <div className="flex flex-wrap overflow-hidden rounded-lg border bg-card text-sm">
      <Link
        href={`${reportHref(base)}&view=month${current ? "" : `&month=${r.month.slice(0, 7)}`}`}
        className="flex grow flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="font-medium">{current ? "Links this month" : `Links in ${formatMonth(r.month)}`}</span>
        <span className={cn("font-medium tabular-nums", r.monthBehind && "text-warning")}>{ofGoal(r.monthDone, r.monthTarget)}</span>
        <span className="text-muted-foreground tabular-nums">
          Weekly {r.monthWeekly} · One-time {r.monthDone - r.monthWeekly}
        </span>
      </Link>
      {current && (
        <Link
          href={`${linksHref(base, "manual", "weekly")}&tab=week`}
          className="flex grow flex-wrap items-center gap-x-2 gap-y-0.5 border-t px-3 py-2 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:border-t-0 sm:border-l"
        >
          <span className="font-medium">Weekly links this week</span>
          <span className={cn("font-medium tabular-nums", r.behind && "text-warning")}>{ofGoal(r.done, r.target)}</span>
          <span className="text-muted-foreground tabular-nums">
            {r.target === 0 ? "No weekly goal yet" : r.behind ? "Behind" : r.planned > 0 ? `${r.planned} still to post` : ""}
          </span>
        </Link>
      )}
    </div>
  )
}
