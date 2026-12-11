import { formatMonth } from "@/lib/dates"
import { cn } from "@/lib/utils"

import { money } from "../labels"
import type { CostsHistoryMonth } from "../types"
import { COST_KINDS, KindLegend } from "./parts"

/**
 * The last months side by side: one stacked column per month in the fixed kind order, a legend,
 * hover titles per part, and the same numbers as a table under "Show as a table".
 */
export function HistoryChart({ months, current }: { months: CostsHistoryMonth[]; current: string }) {
  const totals = months.map((m) => COST_KINDS.reduce((s, k) => s + m[k.key], 0))
  const max = Math.max(...totals, 0.0001)
  const used = COST_KINDS.filter((k) => months.some((m) => m[k.key] > 0))

  if (totals.every((t) => t === 0)) {
    return <p className="text-sm text-muted-foreground">No costs recorded in these months.</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border bg-card px-4 pt-4 pb-3">
        <div className="flex h-44 items-end gap-3 border-b border-border/70">
          {months.map((m, i) => (
            <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] text-muted-foreground tabular-nums">{money(totals[i])}</span>
              <div
                role="img"
                aria-label={`${formatMonth(m.month, true)}: ${money(totals[i])}`}
                className="flex w-full max-w-12 flex-col-reverse gap-0.5"
                style={{ height: `${(totals[i] / max) * 85}%` }}
              >
                {used
                  .filter((k) => m[k.key] > 0)
                  .map((k, j, arr) => (
                    <span
                      key={k.key}
                      title={`${formatMonth(m.month)} · ${k.label}: ${money(m[k.key])}`}
                      className={cn(k.fill, "min-h-px w-full", j === arr.length - 1 && "rounded-t-[4px]")}
                      style={{ height: `${(m[k.key] / totals[i]) * 100}%` }}
                    />
                  ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-3">
          {months.map((m) => (
            <span
              key={m.month}
              className={cn(
                "flex-1 text-center text-xs text-muted-foreground",
                m.month === current && "font-medium text-foreground",
              )}
            >
              {formatMonth(m.month)}
            </span>
          ))}
        </div>
      </div>
      <KindLegend kinds={used} />
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
        <div className="mt-2 overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Costs per month</caption>
            <thead>
              <tr className="bg-muted text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2 text-left font-medium">Month</th>
                {used.map((k) => (
                  <th key={k.key} scope="col" className="px-3 py-2 text-right font-medium">{k.label}</th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {months.map((m, i) => (
                <tr key={m.month}>
                  <td className="px-3 py-2">{formatMonth(m.month, true)}</td>
                  {used.map((k) => (
                    <td key={k.key} className="px-3 py-2 text-right tabular-nums">{money(m[k.key])}</td>
                  ))}
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{money(totals[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
