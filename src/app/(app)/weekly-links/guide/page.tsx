import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { PrintButton } from "@/features/backlinks/links/components/print-button"
import { VaGuide } from "@/features/backlinks/links/components/va-guide"
import { findAgencyItem } from "@/lib/navigation"

export const metadata: Metadata = { title: "Weekly links guide" }

/** How to make weekly links and when a link is good (plan 13, Phase 11). Also prints as one document. */
export default function WeeklyLinksGuidePage() {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findAgencyItem("weekly-links")!} />
      </Suspense>
      <PageHeader
        title="Weekly links guide"
        description="How to make a client's weekly links, and how to tell a good one from a bad one."
        actions={
          <div className="flex gap-2 print:hidden">
            <PrintButton />
            <Button asChild variant="outline">
              <Link href="/weekly-links">Open Weekly links</Link>
            </Button>
          </div>
        }
      />
      <VaGuide />
    </div>
  )
}
