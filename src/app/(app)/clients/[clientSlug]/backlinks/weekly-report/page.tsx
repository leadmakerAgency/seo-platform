import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { AccessGuard } from "@/components/layout/access-guard"
import { Skeleton } from "@/components/ui/skeleton"
import { weekPages } from "@/features/backlinks/links/goal"
import { getReportLinks } from "@/features/backlinks/links/queries"
import { getClientBySlug } from "@/features/clients/queries"
import { getReportContacts } from "@/features/reports/queries"
import { WeeklyReportView } from "@/features/reports/weekly/components/weekly-report-view"
import { getWeeklyClient, getWeeklyReport, getWeeklyReports } from "@/features/reports/weekly/queries"
import { weeklyPageUrl } from "@/features/reports/weekly/send"
import { getCurrentMember } from "@/lib/auth"
import { addDays, agencyToday } from "@/lib/dates"
import { hasAnthropicKey, hasReportEmail } from "@/lib/env.server"
import { clientHref, findClientSection } from "@/lib/navigation"
import { requestOrigin } from "@/lib/origin"
import { can } from "@/lib/roles"

export const metadata: Metadata = { title: "Weekly report" }

type Props = PageProps<"/clients/[clientSlug]/backlinks/weekly-report">

/** The client's weekly work report (plan 13, Phase 10): ?week= any day of it, last week by default. */
export default function WeeklyReportPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        {/* The same people who can open the Monthly report. */}
        <AccessGuard item={findClientSection("report")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([params, searchParams, getCurrentMember()])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const today = agencyToday()
  const raw = Array.isArray(search.week) ? search.week[0] : search.week
  const pages = weekPages(raw ?? addDays(today, -7), today)
  const [report, reports, links, details, contacts, origin] = await Promise.all([
    getWeeklyReport(client.id, pages.week),
    getWeeklyReports(client.id),
    getReportLinks(client.id, pages.week, addDays(pages.week, 6)),
    getWeeklyClient(client.id),
    getReportContacts(client.id),
    requestOrigin(),
  ])
  return (
    <WeeklyReportView
      client={{ id: client.id, name: client.name }}
      details={details}
      backlinks={clientHref(client.slug, "backlinks")}
      pages={pages}
      report={report}
      reports={reports}
      links={links}
      contacts={contacts}
      link={report?.viewToken ? weeklyPageUrl(origin, report.viewToken) : null}
      canManage={can(member.role, "backlinks.weekly_report")}
      hasAi={hasAnthropicKey()}
      hasEmail={hasReportEmail()}
    />
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-[200px] w-full rounded-lg" />
      <Skeleton className="h-[360px] w-full rounded-lg" />
    </div>
  )
}
