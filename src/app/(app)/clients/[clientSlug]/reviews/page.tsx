import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { Plus } from "@/components/icons"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { StatStripSkeleton } from "@/components/common/stat-strip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import { Notice } from "@/features/reviews/components/bits"
import { NewRequestSheet } from "@/features/reviews/components/new-request-sheet"
import { IntakeCard, SettingsForm } from "@/features/reviews/components/settings-form"
import { SyncButton } from "@/features/reviews/components/sync-button"
import { FeedbackTab, RequestsTab, ReviewsTab } from "@/features/reviews/components/tabs"
import { TAB_LABEL, TABS, type ReviewsTab as Tab } from "@/features/reviews/constants"
import { getReviewsBase } from "@/features/reviews/queries"
import { parseReviewsParams, reviewsHref } from "@/features/reviews/search-params"
import { sendingChannels } from "@/features/reviews/send"
import { getCurrentMember } from "@/lib/auth"
import { hasZernioApiKey } from "@/lib/env.server"
import { formatNumber, formatRelative } from "@/lib/format"
import { clientHref, findClientSection } from "@/lib/navigation"
import { requestOrigin } from "@/lib/origin"
import { can } from "@/lib/roles"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Reviews" }

type Props = PageProps<"/clients/[clientSlug]/reviews">

export default function ReviewsPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("reviews")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([
    params,
    searchParams,
    getCurrentMember(),
  ])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const p = parseReviewsParams(search)
  const base = clientHref(client.slug, "reviews")
  const canReply = can(member.role, "reviews.reply")
  const canRequest = can(member.role, "reviews.request")
  const canSettings = can(member.role, "reviews.settings")
  const [data, origin] = await Promise.all([getReviewsBase(client.id), requestOrigin()])
  const nowIso = new Date().toISOString()
  const connected = data.accounts.filter((a) => a.status === "connected")
  const needsReconnect = data.accounts.filter((a) => a.status === "needs_reconnect")
  const zernio = hasZernioApiKey()
  const tabProps = { clientId: client.id, base, p, data, nowIso }

  const newRequest = canRequest ? (
    <NewRequestSheet
      clientId={client.id}
      clientName={data.business.name || client.name}
      country={data.business.country}
      available={sendingChannels()}
      hasReviewLink={Boolean(data.settings.googleReviewUrl || data.settings.facebookReviewUrl)}
      trigger={
        <Button>
          <Plus />
          Ask for reviews
        </Button>
      }
    />
  ) : null
  const sync =
    canReply && zernio && connected.length > 0 ? <SyncButton clientId={client.id} /> : null

  const counts: Partial<Record<Tab, number>> = {
    reviews: data.stats.unreplied || undefined,
    feedback: data.requests.feedbackOpen || undefined,
  }

  return (
    <>
      <PageHeader
        eyebrow={client.name}
        title="Reviews"
        description="Every Google and Facebook review in one place with a reply drafted, review requests to recent customers, and private feedback from unhappy ones."
        actions={
          <>
            {sync}
            {newRequest}
          </>
        }
      />

      {!zernio ? (
        <Notice>
          Reviews come in through Zernio, which isn&apos;t set up on the server yet. An admin needs
          to add ZERNIO_API_KEY.
        </Notice>
      ) : connected.length === 0 ? (
        <Notice
          action={
            can(member.role, "connections.manage") ? (
              <Button asChild variant="outline" size="sm">
                <Link href={clientHref(client.slug, "connections")}>Open Connections</Link>
              </Button>
            ) : undefined
          }
        >
          {needsReconnect.length
            ? "The client's Google or Facebook account needs reconnecting before new reviews come in and replies can be posted."
            : "Connect the client's Google Business Profile (and Facebook page, if they use it) to see and answer their reviews here."}
        </Notice>
      ) : data.settings.syncError ? (
        <Notice>
          The last check for reviews didn&apos;t work: {data.settings.syncError}
          {data.settings.syncedAt && ` (${formatRelative(data.settings.syncedAt)})`}
        </Notice>
      ) : null}

      {canRequest &&
        !data.settings.googleReviewUrl &&
        !data.settings.facebookReviewUrl &&
        p.tab !== "settings" && (
          <Notice
            tone="info"
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={reviewsHref(base, p, { tab: "settings" })} scroll={false}>
                  Add the link
                </Link>
              </Button>
            }
          >
            Add the client&apos;s Google review link in Settings before sending requests, so happy
            customers have somewhere to go.
          </Notice>
        )}

      <nav
        aria-label="Reviews sections"
        className="flex w-fit max-w-full overflow-x-auto rounded-lg border bg-card p-0.5"
      >
        {TABS.filter((t) => t !== "settings" || canRequest || canSettings).map((t) => {
          const active = t === p.tab
          return (
            <Link
              key={t}
              href={reviewsHref(base, p, { tab: t })}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-2 rounded-md px-3 text-sm whitespace-nowrap transition-colors",
                active
                  ? "bg-foreground text-background dark:bg-muted dark:text-foreground dark:ring-1 dark:ring-input"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {TAB_LABEL[t]}
              {counts[t] !== undefined && (
                <span
                  className={cn(
                    "rounded-sm px-1.5 text-xs tabular-nums",
                    active ? "bg-background/20 dark:bg-background" : "bg-muted",
                  )}
                >
                  {formatNumber(counts[t]!)}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      <Suspense
        key={`${p.tab}-${p.show}-${p.status}-${p.feedback}-${p.limit}`}
        fallback={<TabSkeleton />}
      >
        {p.tab === "reviews" && <ReviewsTab {...tabProps} canReply={canReply} emptyAction={sync} />}
        {p.tab === "requests" && (
          <RequestsTab {...tabProps} canWork={canRequest} newRequest={newRequest} />
        )}
        {p.tab === "feedback" && <FeedbackTab {...tabProps} canWork={canRequest} />}
        {p.tab === "settings" && (
          <div className="flex flex-col gap-8">
            <SettingsForm
              key={data.settings.saved ? "saved" : "new"}
              clientId={client.id}
              businessName={data.business.name || client.name}
              settings={data.settings}
              canEdit={canSettings}
            />
            <IntakeCard
              clientId={client.id}
              url={
                data.settings.intakeToken
                  ? `${origin}/api/reviews/intake/${data.settings.intakeToken}`
                  : null
              }
              canEdit={canSettings}
            />
          </div>
        )}
      </Suspense>
    </>
  )
}

function TabSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <StatStripSkeleton />
      <Skeleton className="h-[320px] w-full rounded-lg" />
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-9 w-[380px] max-w-full rounded-lg" />
      <TabSkeleton />
    </div>
  )
}
