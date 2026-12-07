import type { Metadata } from "next"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { StopPage } from "@/features/reviews/components/customer-page"
import { getReviewPage } from "@/features/reviews/customer"
import { CustomerShell, LinkGone } from "../shell"

export const metadata: Metadata = {
  title: { absolute: "Stop review requests" },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
}

/** "Don't send me these" from the email footer. Opting out takes a click (link scanners don't). */
export default function ReviewStopPage({ params }: PageProps<"/r/[token]/stop">) {
  return (
    <CustomerShell>
      <Suspense fallback={<Skeleton className="h-24 w-full" />}>
        <Content params={params} />
      </Suspense>
    </CustomerShell>
  )
}

async function Content({ params }: { params: PageProps<"/r/[token]/stop">["params"] }) {
  const { token } = await params
  const data = await getReviewPage(token)
  if (!data) return <LinkGone />
  return <StopPage token={token} initial={data} />
}
