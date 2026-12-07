import Link from "next/link"
import type { ReactNode } from "react"

import { StatStrip } from "@/components/common/stat-strip"
import { StatusTag } from "@/components/common/status"
import { formatDate, formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { requestStage, STAGE_META, type FeedbackFilter } from "../constants"
import { getFeedback, getRequests, getReviews, type ReviewsBase } from "../queries"
import { reviewsHref, type ReviewsParams } from "../search-params"
import { reviewPageUrl } from "../send"
import { EmptyPanel, Panel, Stars } from "./bits"
import { FeedbackItem } from "./feedback-item"
import { RequestActions } from "./request-actions"
import { ReviewCard } from "./review-card"

type TabProps = {
  clientId: string
  base: string
  p: ReviewsParams
  data: ReviewsBase
  nowIso: string
}

function MoreLink({ href, shown }: { href: string; shown: number }) {
  return (
    <div className="flex justify-center">
      <Link
        href={href}
        scroll={false}
        className="text-sm text-brand underline-offset-4 hover:underline"
      >
        Show more (showing {shown})
      </Link>
    </div>
  )
}

// ---------------------------------------------------------------------------

export async function ReviewsTab({
  clientId,
  base,
  p,
  data,
  nowIso,
  canReply,
  emptyAction,
}: TabProps & { canReply: boolean; emptyAction?: ReactNode }) {
  const { items, more } = await getReviews(clientId, p.show, p.limit)
  const s = data.stats
  return (
    <div className="flex flex-col gap-4">
      <StatStrip
        label="Filter reviews"
        items={[
          {
            key: "all",
            label: "All reviews",
            count: s.total,
            href: reviewsHref(base, p, { show: "all" }),
            selected: p.show === "all",
            note:
              s.average != null ? (
                <span className="flex items-center gap-1.5">
                  <Stars rating={Math.round(s.average)} /> {s.average.toFixed(1)} average
                </span>
              ) : undefined,
          },
          {
            key: "unreplied",
            label: "No reply yet",
            count: s.unreplied,
            href: reviewsHref(base, p, { show: "unreplied" }),
            selected: p.show === "unreplied",
            tone: "warning",
            dot: "warning",
          },
          {
            key: "low",
            label: "1 to 3 stars",
            count: s.low,
            href: reviewsHref(base, p, { show: "low" }),
            selected: p.show === "low",
            tone: "danger",
            dot: "danger",
          },
          {
            key: "month",
            label: "New this month",
            count: s.newThisMonth,
            href: reviewsHref(base, p, { show: "month" }),
            selected: p.show === "month",
          },
        ]}
      />
      {items.length === 0 ? (
        s.total === 0 ? (
          <EmptyPanel
            title="No reviews yet"
            description={
              data.accounts.some((a) => a.status === "connected")
                ? "Reviews from the connected Google and Facebook accounts show up here, usually within minutes. Check now if you just connected."
                : "Connect the client's Google Business Profile or Facebook page in Connections, then their reviews show up here."
            }
            action={emptyAction}
          />
        ) : (
          <EmptyPanel
            title="Nothing here"
            description="No reviews match this filter. Pick another box above."
          />
        )
      ) : (
        <Panel className="divide-y">
          {items.map((r) => (
            <ReviewCard key={r.id} review={r} canReply={canReply} nowIso={nowIso} />
          ))}
        </Panel>
      )}
      {more && (
        <MoreLink href={reviewsHref(base, p, { limit: p.limit * 2 })} shown={items.length} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

const CHANNEL_LABEL: Record<string, string> = { email: "Email", sms: "Text" }

export async function RequestsTab({
  clientId,
  base,
  p,
  data,
  nowIso,
  canWork,
  newRequest,
}: TabProps & { canWork: boolean; newRequest?: ReactNode }) {
  const { items, more } = await getRequests(clientId, p.status, p.limit)
  const r = data.requests
  const now = new Date(nowIso)
  return (
    <div className="flex flex-col gap-4">
      <StatStrip
        label="Requests this month"
        items={[
          {
            key: "all",
            label: "Sent this month",
            count: r.sentThisMonth,
            href: reviewsHref(base, p, { status: "all" }),
            selected: p.status === "all",
            note: r.target ? `Target ${r.target} a month` : undefined,
          },
          {
            key: "opened",
            label: "Opened",
            count: r.opened,
            href: reviewsHref(base, p, { status: "opened" }),
            selected: p.status === "opened",
            note: "this month",
          },
          {
            key: "rated",
            label: "Rated",
            count: r.rated,
            href: reviewsHref(base, p, { status: "rated" }),
            selected: p.status === "rated",
            dot: "brand",
            note: "this month",
          },
          {
            key: "google",
            label: "Went to review",
            count: r.clicked,
            href: reviewsHref(base, p, { status: "google" }),
            selected: p.status === "google",
            dot: "success",
            tone: "success",
            note: "this month",
          },
          ...(r.failed
            ? [
                {
                  key: "failed",
                  label: "Not sent",
                  count: r.failed,
                  href: reviewsHref(base, p, { status: "failed" }),
                  selected: p.status === "failed",
                  dot: "danger" as const,
                  tone: "danger" as const,
                },
              ]
            : []),
        ]}
      />
      {items.length === 0 ? (
        <EmptyPanel
          title={p.status === "all" ? "No requests yet" : "Nothing here"}
          description={
            p.status === "all"
              ? "Ask the client's recent customers for a review: one at a time, or upload a list from their booking tool."
              : "No requests match this filter. Pick another box above."
          }
          action={p.status === "all" ? newRequest : undefined}
        />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Customer</th>
                <th className="px-3 py-2 text-left font-medium">Sent by</th>
                <th className="px-3 py-2 text-left font-medium">Where it got to</th>
                <th className="px-3 py-2 text-left font-medium">When</th>
                <th className="w-px px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((q) => {
                const stage = requestStage(q)
                const meta = STAGE_META[stage]
                const when =
                  q.feedbackAt ??
                  q.googleClickedAt ??
                  q.facebookClickedAt ??
                  q.openedAt ??
                  q.sentAt ??
                  q.createdAt
                return (
                  <tr key={q.id} className="hover:bg-muted/60">
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col">
                        <span className="font-medium">{q.customerName}</span>
                        <span className="text-xs text-muted-foreground">
                          {[q.email, q.phone].filter(Boolean).join(" · ") || "Link only"}
                        </span>
                        {q.jobNote && (
                          <span className="text-xs text-muted-foreground">{q.jobNote}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
                      {q.channels.length
                        ? q.channels.map((c) => CHANNEL_LABEL[c] ?? c).join(" + ")
                        : "Link"}
                      {q.source === "csv" ? " · list" : q.source === "intake" ? " · automatic" : ""}
                      {q.reminderSentAt && <div>Reminder sent</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <span className="flex items-center gap-2">
                          <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
                          {q.rating != null && <Stars rating={q.rating} />}
                        </span>
                        {stage === "failed" && q.lastError && (
                          <span className="max-w-[40ch] text-xs text-danger">{q.lastError}</span>
                        )}
                        {stage === "queued" && q.lastError && (
                          <span className="max-w-[40ch] text-xs text-muted-foreground">
                            {q.lastError}
                          </span>
                        )}
                        {stage === "queued" && new Date(q.sendAfter) > now && (
                          <span className="text-xs text-muted-foreground">
                            Goes out {formatRelative(q.sendAfter, now)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className="px-3 py-2.5 text-xs whitespace-nowrap text-muted-foreground"
                      title={formatDate(when)}
                    >
                      {formatRelative(when, now)}
                    </td>
                    <td className="px-3 py-2.5">
                      <RequestActions
                        id={q.id}
                        url={reviewPageUrl(q.linkBase, q.token)}
                        canWork={canWork}
                        canCancel={q.status === "queued" || q.status === "failed"}
                        canRetry={q.status === "failed" && !q.stoppedAt}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Panel>
      )}
      {more && (
        <MoreLink href={reviewsHref(base, p, { limit: p.limit * 2 })} shown={items.length} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

const FEEDBACK_LABEL: Record<FeedbackFilter, string> = {
  open: "Open",
  handled: "Handled",
  all: "All",
}

export async function FeedbackTab({
  clientId,
  base,
  p,
  nowIso,
  canWork,
}: TabProps & { canWork: boolean }) {
  const items = await getFeedback(clientId, p.feedback)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[72ch] text-sm text-muted-foreground">
          What unhappy customers told the business privately. It isn&apos;t posted anywhere. Get in
          touch, put it right, then mark it handled.
        </p>
        <nav aria-label="Filter feedback" className="flex w-fit rounded-lg border bg-card p-0.5">
          {(["open", "handled", "all"] as const).map((f) => (
            <Link
              key={f}
              href={reviewsHref(base, p, { show: f })}
              scroll={false}
              aria-current={p.feedback === f ? "page" : undefined}
              className={cn(
                "h-7 rounded-md px-3 text-sm leading-7 transition-colors",
                p.feedback === f
                  ? "bg-foreground text-background dark:bg-muted dark:text-foreground dark:ring-1 dark:ring-input"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {FEEDBACK_LABEL[f]}
            </Link>
          ))}
        </nav>
      </div>
      {items.length === 0 ? (
        <EmptyPanel
          title={p.feedback === "open" ? "Nothing to handle" : "No private feedback yet"}
          description="When a customer rates 1 to 3 stars, they can also write to the business privately. It lands here and the client's account manager is told."
        />
      ) : (
        <Panel className="divide-y">
          {items.map((f) => (
            <FeedbackItem key={f.id} item={f} canWork={canWork} nowIso={nowIso} />
          ))}
        </Panel>
      )}
    </div>
  )
}
