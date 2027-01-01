import Link from "next/link"

import { Dash, ProgressCount } from "@/components/common/progress-count"
import { StatusTag } from "@/components/common/status"
import { ChevronLeft, ChevronRight } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { ClientAvatar } from "@/features/clients/components/client-avatar"
import { STAGE_LABELS } from "@/features/clients/constants"
import { REPORT_STATUS_META } from "@/features/reports/constants"
import type { WeeklyStatus } from "@/features/reports/weekly/data"
import { formatMonth } from "@/lib/dates"
import { formatNumber } from "@/lib/format"
import { clientHref } from "@/lib/navigation"
import { linksHref, reportHref } from "../../components/mode-tabs"
import { splitGoals, type weekPages } from "../goal"
import type { WeeklySummary } from "../summary"
import { weekLabel } from "../week"

const PAGE = "/weekly-links"

/** Every client's weekly links in one week: done, target, who works on it and links that are gone. */
export function WeeklyOverview({
  rows,
  pages,
  canSetGoal,
  reports,
  canMakeReport,
}: {
  rows: WeeklySummary[]
  pages: ReturnType<typeof weekPages>
  /** Admins and managers: where to set a goal. */
  canSetGoal: boolean
  /** This week's client reports, by client; null for people who can't open them. */
  reports: Map<string, WeeklyStatus> | null
  canMakeReport: boolean
}) {
  const { shown, without, behind, done, target } = splitGoals(rows)
  const month = rows[0]?.month
  const weekParam = pages.current ? "" : `&week=${pages.week}`

  return (
    <section className="flex flex-col gap-4" aria-label="Weekly links by client">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1">
          <Button asChild size="icon-sm" variant="ghost">
            <Link href={`${PAGE}?week=${pages.prev}`} aria-label="The week before">
              <ChevronLeft />
            </Link>
          </Button>
          <h2 className="font-heading text-base font-semibold tabular-nums">Week of {weekLabel(pages.week)}</h2>
          {pages.next ? (
            <Button asChild size="icon-sm" variant="ghost">
              <Link href={`${PAGE}?week=${pages.next}`} aria-label="The week after">
                <ChevronRight />
              </Link>
            </Button>
          ) : (
            <Button size="icon-sm" variant="ghost" disabled aria-label="The week after">
              <ChevronRight />
            </Button>
          )}
          {!pages.current && (
            <Button asChild size="sm" variant="ghost">
              <Link href={PAGE}>This week</Link>
            </Button>
          )}
        </div>
        {target > 0 && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {formatNumber(done)} of {formatNumber(target)} done
            {behind > 0 && (
              <span className="text-warning">
                {" "}
                · {behind} {behind === 1 ? "client is" : "clients are"} behind
              </span>
            )}
          </p>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-card px-6 py-12 text-center text-sm">
          <p className="font-medium">{rows.length === 0 ? "No clients yet" : "No weekly links in this week"}</p>
          <p className="mt-1 text-muted-foreground">
            {rows.length === 0
              ? "Clients you can see appear here with their weekly links."
              : canSetGoal
                ? "Set “Weekly links per week” in a client's Edit details, and their week shows up here."
                : "A client shows up here when they have a weekly goal or a planned post."}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Client</th>
                <th className="px-3 py-2 font-medium">Done</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Still to post</th>
                <th className="px-3 py-2 font-medium">Who works on it</th>
                <th className="px-3 py-2 font-medium">Gone links</th>
                <th className="px-3 py-2 font-medium">{month ? `All links in ${formatMonth(month)}` : "All links"}</th>
                {reports && <th className="px-3 py-2 font-medium">Client report</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((r) => {
                const base = clientHref(r.slug, "backlinks")
                return (
                  <tr key={r.clientId} className="hover:bg-muted/40">
                    <td className="max-w-[240px] px-4 py-2.5">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <ClientAvatar name={r.name} path={r.avatarPath} size="sm" />
                        <Link
                          href={`${linksHref(base, "manual", "weekly")}&tab=week${weekParam}`}
                          className="truncate font-medium hover:underline"
                        >
                          {r.name}
                        </Link>
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <ProgressCount done={r.done} target={r.target} warn={r.behind} />
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Status row={r} current={pages.current} />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.planned ? formatNumber(r.planned) : <Dash />}</td>
                    <td className="max-w-[200px] truncate px-3 py-2.5">
                      {r.workers.length ? r.workers.join(", ") : <span className="text-muted-foreground">Nobody yet</span>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                      {r.toCheck > 0 && (
                        <Link href={`${reportHref(base)}&view=all`} className="font-medium text-danger hover:underline">
                          {r.toCheck} to check
                        </Link>
                      )}
                      {r.toCheck > 0 && r.gone > 0 && " · "}
                      {r.gone > 0 && <span>{r.gone} gone</span>}
                      {!r.toCheck && !r.gone && <Dash />}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                      <span className={r.monthBehind ? "font-medium text-warning" : "font-medium"}>{r.monthDone}</span>
                      {r.monthTarget > 0 && <span className="text-muted-foreground"> of {r.monthTarget}</span>}
                      <span className="block text-xs text-muted-foreground">
                        Weekly {r.monthWeekly} · One-time {r.monthDone - r.monthWeekly}
                      </span>
                    </td>
                    {reports && (
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <ReportCell
                          href={`${base}/weekly-report?week=${pages.week}`}
                          status={reports.get(r.clientId)}
                          canMake={canMakeReport && !pages.current && r.done > 0}
                        />
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {shown.length > 0 && without.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          No weekly goal: {without.map((r) => r.name).join(", ")}.{canSetGoal && " Set one in the client's Edit details."}
        </p>
      )}
    </section>
  )
}

function ReportCell({ href, status, canMake }: { href: string; status: WeeklyStatus | undefined; canMake: boolean }) {
  if (!status && !canMake) return <Dash />
  const meta = status && REPORT_STATUS_META[status]
  return (
    <Link href={href} className="font-medium hover:underline">
      {meta ? <StatusTag tone={meta.tone}>{meta.label}</StatusTag> : "Make it"}
    </Link>
  )
}

function Status({ row: r, current }: { row: WeeklySummary; current: boolean }) {
  if (r.stage !== "active") return <StatusTag tone="neutral">{STAGE_LABELS[r.stage]}</StatusTag>
  if (r.target === 0) return <span className="text-muted-foreground">No goal</span>
  if (r.done >= r.target) return <StatusTag tone="success">Done</StatusTag>
  if (!current) return <StatusTag tone="warning">Short by {r.target - r.done}</StatusTag>
  return r.behind ? <StatusTag tone="warning">Behind</StatusTag> : <StatusTag tone="info">On the way</StatusTag>
}
