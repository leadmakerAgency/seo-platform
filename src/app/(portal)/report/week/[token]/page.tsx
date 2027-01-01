import type { Metadata } from "next"
import { Suspense } from "react"

import { Download } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { WeeklyDocument } from "@/features/reports/weekly/components/weekly-document"
import { getClientWeeklyReport } from "@/features/reports/weekly/public"

export const metadata: Metadata = {
  title: { absolute: "Weekly Work Report · LeadMaker" },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
}

/** The client's weekly work report (plan 13, Phase 10): the private link from the email, no sign-in. */
export default function ClientWeeklyReportPage({ params }: PageProps<"/report/week/[token]">) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <Suspense fallback={<Skeleton className="h-[480px] w-full rounded-lg" />}>
          <Content params={params} />
        </Suspense>
      </main>
    </div>
  )
}

async function Content({ params }: { params: PageProps<"/report/week/[token]">["params"] }) {
  const { token } = await params
  const report = await getClientWeeklyReport(token)
  if (!report)
    return (
      <div className="mx-auto mt-10 flex max-w-[560px] flex-col gap-2 rounded-lg border bg-card p-6">
        <h1 className="font-heading text-xl font-semibold tracking-tight">This report link isn&apos;t active</h1>
        <p className="text-[15px] text-muted-foreground">
          It may have been mistyped, or the report was updated and has a new link. Ask your LeadMaker account
          manager for the latest one.
        </p>
      </div>
    )
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap justify-end gap-2">
        {/* Plain links: the routes send the files as downloads. */}
        <Button asChild variant="outline">
          <a href={`/report/week/${token}/pdf`}>
            <Download />
            PDF
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={`/report/week/${token}/xlsx`}>
            <Download />
            Excel
          </a>
        </Button>
      </div>
      <WeeklyDocument data={report} />
    </div>
  )
}
