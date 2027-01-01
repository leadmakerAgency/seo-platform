"use client"

import Link from "next/link"

import { StatusDot } from "@/components/common/status"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { formatPlainDay } from "../../manual/components/bits"
import { GUIDE_HREF } from "../constants"
import { MEASURE_META, MEASURES, percentOf, qualityOf, reached, type Measure, type Quality } from "../quality"
import { MADE_BY_LABELS, type ReportLink } from "../sheet"

/** "How good are these links?": our team and the outside company beside the goals, for the period on screen. */
export function LinkQuality({ links, today }: { links: ReportLink[]; today: string }) {
  const sides = (["team", "vendor"] as const)
    .map((madeBy) => ({ madeBy, q: qualityOf(links, madeBy, today) }))
    .filter((s) => s.q.links > 0)
  if (sides.length === 0) return null
  const th = "px-3 py-2 font-medium"
  return (
    <details className="group rounded-lg border bg-card text-sm">
      <summary className="cursor-pointer px-4 py-3 font-medium marker:text-muted-foreground">How good are these links?</summary>
      <div className="overflow-x-auto border-t">
        <table className="w-full min-w-[25rem]">
          <thead className="border-b bg-muted text-xs text-muted-foreground">
            <tr>
              <th className={cn(th, "text-left")}>Measure</th>
              <th className={cn(th, "w-14 text-right sm:w-20")}>Goal</th>
              {sides.map((s) => (
                <th key={s.madeBy} className={cn(th, "w-28 text-right sm:w-40")}>
                  {MADE_BY_LABELS[s.madeBy]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y align-top">
            <tr>
              <th scope="row" className={cn(th, "text-left")}>
                Links
              </th>
              <td className="px-3 py-2" />
              {sides.map((s) => (
                <td key={s.madeBy} className="px-3 py-2 text-right tabular-nums">
                  {formatNumber(s.q.links)}
                </td>
              ))}
            </tr>
            {MEASURES.map((m) => (
              <tr key={m}>
                <th scope="row" className={cn(th, "text-left")}>
                  {MEASURE_META[m].label}
                  <span className="hidden text-xs font-normal text-muted-foreground sm:block">{MEASURE_META[m].means}</span>
                </th>
                <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">{Math.round(MEASURE_META[m].goal * 100)}%</td>
                {sides.map((s) => (
                  <ScoreCell key={s.madeBy} measure={m} q={s.q} />
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className={cn(th, "text-left")}>
                Time per link
                <span className="hidden text-xs font-normal text-muted-foreground sm:block">Average of the minutes written down</span>
              </th>
              <td className="px-3 py-2" />
              {sides.map((s) => (
                <td key={s.madeBy} className="px-3 py-2 text-right tabular-nums">
                  {s.q.minutes === null ? <span className="text-muted-foreground">Not written down</span> : `${s.q.minutes} min`}
                  {s.q.minutes !== null && (
                    <span className="block text-xs text-muted-foreground">
                      {formatNumber(s.q.timed)} of {formatNumber(s.q.links)} links
                    </span>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="border-t px-4 py-3 text-[13px] text-muted-foreground">
        For the period shown above, without one-time listings. Links without a clear answer aren&apos;t counted.{" "}
        <Link href={`${GUIDE_HREF}#good`} className="text-brand hover:underline">
          When is a link good?
        </Link>
      </p>
    </details>
  )
}

function ScoreCell({ measure, q }: { measure: Measure; q: Quality }) {
  const s = q.scores[measure]
  const ok = reached(measure, s)
  return (
    <td className="px-3 py-2 text-right tabular-nums">
      {ok === null ? (
        <span className="text-muted-foreground">
          {measure === "stays" && q.staysFrom ? `From ${formatPlainDay(q.staysFrom)}` : "Not known yet"}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 font-medium">
          <StatusDot tone={ok ? "success" : "warning"} />
          {percentOf(s)}%<span className="sr-only">{ok ? ", goal reached" : ", below the goal"}</span>
        </span>
      )}
      {(s.of > 0 || s.unknown > 0) && (
        <span className="block text-xs text-muted-foreground">
          {s.of > 0 && `${formatNumber(s.good)} of ${formatNumber(s.of)}`}
          {s.of > 0 && s.unknown > 0 && " · "}
          {s.unknown > 0 && `${formatNumber(s.unknown)} not known`}
        </span>
      )}
    </td>
  )
}
