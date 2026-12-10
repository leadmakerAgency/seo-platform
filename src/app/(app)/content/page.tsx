import { FileText } from "@/components/icons"
import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { PlatformLogo } from "@/components/brand/platform-icons"
import { StatusTag } from "@/components/common/status"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader, Section } from "@/components/layout/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_META } from "@/features/content/constants"
import { APPROVAL_META } from "@/features/content/upgrade-constants"
import { getContentOverview, getMyContent } from "@/features/content/upgrade-queries"
import { getCurrentMember } from "@/lib/auth"
import { agencyMonth, agencyToday, daysLeftInMonth } from "@/lib/dates"
import { formatNumber } from "@/lib/format"
import { clientHref, findAgencyItem } from "@/lib/navigation"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Content" }

/**
 * Every client's content month on one page (docs/plans/content-upgrade/00-plan.md, feature 6):
 * what is published against the target, what is on the way, what waits on the client and what
 * needs a person. Read-only; a row opens that client's Content page.
 */
export default function ContentOverviewPage() {
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={null}>
        <AccessGuard item={findAgencyItem("content")!} />
      </Suspense>
      <PageHeader title="Content" description="This month's articles and posts for every client: what is done, what is on the way and where someone is waiting." />
      <Suspense fallback={<Skeleton className="h-[420px] w-full rounded-lg" />}>
        <Body />
      </Suspense>
    </div>
  )
}

const fmt = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" }).format(new Date(iso))

async function Body() {
  const member = await getCurrentMember()
  const month = agencyMonth()
  const [rows, mine] = await Promise.all([getContentOverview(month), getMyContent(member.id)])
  const daysLeft = daysLeftInMonth(agencyToday())
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`))

  return (
    <>
      {mine.length > 0 && (
        <Section title="Yours to finish" description="Drafts and scheduled items you own, soonest first.">
          <ul className="divide-y rounded-lg border bg-card">
            {mine.slice(0, 12).map((i) => {
              const base = clientHref(i.client.slug, "content")
              const href = `${base}/${i.kind === "article" ? "articles" : "posts"}/${i.id}`
              const waiting = i.status === "draft" && i.approval !== "none"
              return (
                <li key={`${i.kind}-${i.id}`}>
                  <Link href={href} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40">
                    <span className="w-[72px] shrink-0 text-muted-foreground tabular-nums">{i.when ? fmt(i.when) : "No date"}</span>
                    <span className="w-[160px] shrink-0 truncate text-muted-foreground">{i.client.name}</span>
                    {i.kind === "article" ? (
                      <FileText className="size-4 shrink-0 text-muted-foreground" aria-label="Article" />
                    ) : (
                      <span className="flex shrink-0 -space-x-0.5">
                        {[...new Set(i.platforms)].slice(0, 3).map((p) => (
                          <PlatformLogo key={p} platform={p} className="size-4" />
                        ))}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    {waiting && i.approval !== "none" ? (
                      <StatusTag tone={APPROVAL_META[i.approval].tone}>{APPROVAL_META[i.approval].label}</StatusTag>
                    ) : (
                      <StatusTag tone={STATUS_META[i.status].tone}>{STATUS_META[i.status].label}</StatusTag>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </Section>
      )}

      <Section title={`${monthName}, by client`} description={`${daysLeft} ${daysLeft === 1 ? "day" : "days"} left in the month. Clients that need someone come first.`}>
        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-card px-6 py-12 text-center">
            <p className="text-sm font-medium">No clients yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Clients you can see appear here with their content for the month.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Client</th>
                  <th className="px-3 py-2 font-medium">Articles</th>
                  <th className="px-3 py-2 font-medium">Google posts</th>
                  <th className="px-3 py-2 text-right font-medium">Scheduled</th>
                  <th className="px-3 py-2 text-right font-medium">Drafts</th>
                  <th className="px-3 py-2 text-right font-medium">Ideas</th>
                  <th className="px-3 py-2 text-right font-medium">Waiting on client</th>
                  <th className="px-3 py-2 text-right font-medium">Needs attention</th>
                  <th className="px-3 py-2 font-medium">Next</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => {
                  const href = clientHref(r.slug, "content")
                  return (
                    <tr key={r.id} className="hover:bg-muted/40">
                      <td className="max-w-[240px] px-4 py-2.5">
                        <Link href={`${href}?view=list`} className="block truncate font-medium hover:underline">
                          {r.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <Progress done={r.articlesDone} target={r.articlesTarget} />
                      </td>
                      <td className="px-3 py-2.5">
                        <Progress done={r.gbpDone} target={r.gbpTarget} />
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.scheduled ? formatNumber(r.scheduled) : <Dash />}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.drafts ? formatNumber(r.drafts) : <Dash />}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.ideas ? formatNumber(r.ideas) : <Dash />}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r.waiting ? <span className="text-warning">{formatNumber(r.waiting)}</span> : <Dash />}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {r.attention ? (
                          <Link href={`${href}?tab=posts&status=failed`} className="font-medium text-danger hover:underline">
                            {formatNumber(r.attention)}
                          </Link>
                        ) : (
                          <Dash />
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">{r.nextAt ? fmt(r.nextAt) : <Dash />}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  )
}

const Dash = () => <span className="text-muted-foreground/60">–</span>

/** "2 of 4" with a thin line; plain count when the client has no target. */
function Progress({ done, target }: { done: number; target: number }) {
  if (!target) return done ? <span className="tabular-nums">{formatNumber(done)}</span> : <Dash />
  const met = done >= target
  return (
    <span className="flex w-[110px] flex-col gap-1">
      <span className="tabular-nums">
        <span className={cn("font-medium", met && "text-success")}>{formatNumber(done)}</span>
        <span className="text-muted-foreground"> of {formatNumber(target)}</span>
      </span>
      <span className="h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(done, target)}>
        <span className="block h-full bg-success-dot" style={{ width: `${Math.min(100, (done / target) * 100)}%` }} />
      </span>
    </span>
  )
}
