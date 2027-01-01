import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { WeeklyOverview } from "@/features/backlinks/links/components/weekly-overview"
import { GUIDE_HREF } from "@/features/backlinks/links/constants"
import { weekPages } from "@/features/backlinks/links/goal"
import { getWeeklySummary } from "@/features/backlinks/links/summary"
import { getWeekStatuses } from "@/features/reports/weekly/queries"
import { getCurrentMember } from "@/lib/auth"
import { addDays, agencyToday } from "@/lib/dates"
import { canAccess, findAgencyItem, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"

export const metadata: Metadata = { title: "Weekly links" }

type Props = PageProps<"/weekly-links">

/** Every client's weekly backlinks in one week (plan 13, Phase 9). Read-only; a row opens the client's week. */
export default function WeeklyLinksPage({ searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findAgencyItem("weekly-links")!} />
      </Suspense>
      <PageHeader
        title="Weekly links"
        description="The weekly backlinks of every client you can see: what is done, who works on it and which links are gone."
        actions={
          <Button asChild variant="outline">
            <Link href={GUIDE_HREF}>Guide</Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-[420px] w-full rounded-lg" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Body({ searchParams }: Pick<Props, "searchParams">) {
  const [member, search] = await Promise.all([getCurrentMember(), searchParams])
  const today = agencyToday()
  // ?reports=last: the message about Monday's reports opens last week, whenever it is read that week.
  const raw = search.reports === "last" ? addDays(today, -7) : Array.isArray(search.week) ? search.week[0] : search.week
  const pages = weekPages(raw, today)
  const [rows, reports] = await Promise.all([
    getWeeklySummary(null, pages.current ? undefined : pages.week),
    canAccess(findClientSection("report")!, member.role) ? getWeekStatuses(pages.week) : null,
  ])
  return (
    <WeeklyOverview
      rows={rows}
      pages={pages}
      canSetGoal={can(member.role, "clients.update")}
      reports={reports}
      canMakeReport={can(member.role, "backlinks.weekly_report")}
    />
  )
}
