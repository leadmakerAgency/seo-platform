import type { Metadata } from "next"
import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { CustomerReviewPage } from "@/features/reviews/components/customer-page"
import { getReviewPage } from "@/features/reviews/customer"
import { CustomerShell, LinkGone } from "./shell"

export const metadata: Metadata = {
  title: { absolute: "How did we do?" },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
}

/** The customer's review page: a private link from a review request, no sign-in. */
export default function ReviewRequestPage({ params }: PageProps<"/r/[token]">) {
  return (
    <CustomerShell>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} />
      </Suspense>
    </CustomerShell>
  )
}

async function Content({ params }: { params: PageProps<"/r/[token]">["params"] }) {
  const { token } = await params
  const data = await getReviewPage(token)
  if (!data) return <LinkGone />
  return <CustomerReviewPage token={token} initial={data} />
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-8 w-5/6" />
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="mt-4 h-12 w-64" />
    </div>
  )
}
