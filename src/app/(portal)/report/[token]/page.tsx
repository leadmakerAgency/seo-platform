import type { Metadata } from "next"
import { Suspense } from "react"

import { Download } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ReportDocument } from "@/features/reports/components/report-document"
import { getClientReport } from "@/features/reports/public"

export const metadata: Metadata = {
  title: { absolute: "Monthly SEO report · LeadMaker" },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
}

/**
 * The client's monthly report (docs/plans/monthly-report/07-send.md): the private link from the
 * report email, no sign-in. Same document as the team sees, without team notes or hidden parts.
 */
export default function ClientReportPage({ params }: PageProps<"/report/[token]">) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <main className="mx-auto w-full max-w-[1040px] flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
        <Suspense fallback={<PageSkeleton />}>
          <Content params={params} />
        </Suspense>
      </main>
    </div>
  )
}

async function Content({ params }: { params: PageProps<"/report/[token]">["params"] }) {
  const { token } = await params
  const report = await getClientReport(token)
  if (!report) return <LinkGone />
  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <Button asChild variant="outline">
          {/* A plain link: the route sends the file as a download. */}
          <a href={`/report/${token}/pdf`}>
            <Download />
            Download PDF
          </a>
        </Button>
      </div>
      <ReportDocument data={report.data} narrative={report.narrative} hidden={report.hidden} mode="client" />
    </div>
  )
}

function LinkGone() {
  return (
    <div className="mx-auto mt-10 flex max-w-[560px] flex-col gap-2 rounded-lg border bg-card p-6">
      <h1 className="font-heading text-xl font-semibold tracking-tight">This report link isn&apos;t active</h1>
      <p className="text-[15px] text-muted-foreground">
        It may have been mistyped, or the report was updated and sent again with a new link. Ask your
        LeadMaker account manager for the latest one.
      </p>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="ml-auto h-9 w-36" />
      <Skeleton className="h-[260px] w-full rounded-lg" />
      <Skeleton className="h-[420px] w-full rounded-lg" />
    </div>
  )
}
