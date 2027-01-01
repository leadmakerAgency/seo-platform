"use client"

import { Bell } from "@/components/icons"
import Link from "next/link"
import { useCallback, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { PLATFORM_META, type SocialPlatform } from "@/features/connections/constants"
import { markNotificationsRead } from "@/features/tasks/actions"
import { taskNumber } from "@/features/tasks/constants"
import type { NotificationItem } from "@/features/tasks/queries"
import { formatRelative } from "@/lib/format"
import { clientHref } from "@/lib/navigation"
import { cn } from "@/lib/utils"

function describe(n: NotificationItem) {
  const who = n.actorName ?? "Someone"
  const task = n.task
  if (n.kind === "onboarding_opened") {
    return `${n.client?.name ?? "A client"} opened their onboarding link`
  }
  if (n.kind === "onboarding_submitted") {
    return `${n.client?.name ?? "A client"} finished onboarding. Review the details`
  }
  if (n.kind === "connection_lost") {
    const s = n.socialAccount
    if (!s) return "A client account needs reconnecting"
    const label = PLATFORM_META[s.platform as SocialPlatform]?.label ?? "account"
    return `${s.client?.name ?? "A client"}'s ${label} needs reconnecting`
  }
  if (n.kind === "research_finished") {
    return `Keyword research for ${n.client?.name ?? "a client"} is ready. See the better keywords`
  }
  if (n.kind === "dfs_low_balance") {
    return "The DataForSEO balance is low. Top it up so ranking checks keep running"
  }
  if (n.kind === "backlinks_found") {
    return `New backlink places for ${n.client?.name ?? "a client"} are ready to review`
  }
  if (n.kind === "backlinks_failed") {
    return `The backlink search for ${n.client?.name ?? "a client"} didn't finish`
  }
  if (n.kind === "ai_visibility_ready") {
    return `The AI visibility check for ${n.client?.name ?? "a client"} is ready`
  }
  if (n.kind === "ai_visibility_failed") {
    return `The AI visibility check for ${n.client?.name ?? "a client"} didn't finish`
  }
  if (n.kind === "rank_scan_finished") {
    return `The ranking scan for ${n.client?.name ?? "a client"} is ready: see what it ranks for and what to keep`
  }
  if (n.kind === "content_failed") {
    return n.contentArticleId
      ? `An article for ${n.client?.name ?? "a client"} didn't publish to the website`
      : `A post for ${n.client?.name ?? "a client"} didn't publish everywhere`
  }
  if (n.kind === "content_stuck") {
    return `A post for ${n.client?.name ?? "a client"} has been publishing for over an hour. Look at the account before posting it again`
  }
  if (n.kind === "content_published") {
    return n.contentArticleId
      ? `Your article for ${n.client?.name ?? "a client"} is live on the website`
      : `Your scheduled post for ${n.client?.name ?? "a client"} is live`
  }
  if (n.kind === "content_approved") {
    return `${n.client?.name ?? "A client"} approved ${n.contentArticleId ? "an article" : "a post"}`
  }
  if (n.kind === "content_changes") {
    return `${n.client?.name ?? "A client"} asked for changes to ${n.contentArticleId ? "an article" : "a post"}`
  }
  if (n.kind === "content_overdue") {
    return `A post for ${n.client?.name ?? "a client"} was held: the client hasn't approved it and its time has come`
  }
  if (n.kind === "content_comment") {
    return `${who} left a note on ${n.contentArticleId ? "an article" : "a post"} for ${n.client?.name ?? "a client"}`
  }
  if (n.kind === "site_connection_problem") {
    return `${n.client?.name ?? "A client"}'s website connection needs attention`
  }
  if (n.kind === "backlink_follow_up") {
    return `Backlink listings for ${n.client?.name ?? "a client"} need a follow-up today`
  }
  if (n.kind === "weekly_report_ready") {
    return n.client ? `Last week's report for ${n.client.name} is ready to check` : "Last week's client reports are ready to check"
  }
  if (n.kind === "weekly_report_failed") {
    return `The weekly report for ${n.client?.name ?? "a client"} wasn't emailed. Try again`
  }
  if (n.kind === "weekly_links_due") {
    return `${n.client?.name ?? "A client"} has less than half of this week's links. Open the week and post the rest`
  }
  if (n.kind === "backlink_gone") {
    return `A backlink of ${n.client?.name ?? "a client"} is gone. See it in the Link report`
  }
  if (n.kind === "report_ready") {
    return `The monthly report for ${n.client?.name ?? "a client"} is ready to check`
  }
  if (n.kind === "report_failed") {
    return `The monthly report for ${n.client?.name ?? "a client"} wasn't emailed. Try again`
  }
  if (n.kind === "client_deleting") {
    return `${who} marked ${n.client?.name ?? "a client"} for deletion. You can restore it for 7 days`
  }
  if (n.kind === "client_delete_failed") {
    return `Deleting ${n.client?.name ?? "a client"} didn't finish. It's tried again tomorrow`
  }
  if (n.kind === "review_low") {
    return `${n.client?.name ?? "A client"} got a 1 to 3 star review. Reply soon`
  }
  if (n.kind === "review_feedback") {
    return `A customer of ${n.client?.name ?? "a client"} left private feedback`
  }
  if (n.kind === "content_removed") {
    return `An article was removed from ${n.client?.name ?? "a client"}'s website. Publish it again or let it go`
  }
  if (n.kind === "content_removal_check") {
    return `Several articles seem to be gone from ${n.client?.name ?? "a client"}'s website. Is that right?`
  }
  if (n.kind === "keyword_dropped") {
    return `A keyword disappeared from its target page on ${n.client?.name ?? "a client"}'s website`
  }
  if (n.kind === "site_unreadable") {
    return `${n.client?.name ?? "A client"}'s website can't be read, so keywords can't be found on it`
  }
  if (n.kind === "cost_spike") {
    return `${n.client?.name ?? "A client"} cost more than twice its usual amount this month`
  }
  if (n.kind === "cost_x_spend") {
    return "X (Twitter) posts are costing money in Zernio this month"
  }
  if (n.kind === "cost_over_budget") {
    return "Spending is on track to go over this month's budget"
  }
  if (n.kind === "request_answered") {
    const r = n.request
    if (!r) return "A client answered a request"
    const on = task ? ` on ${taskNumber(task.number)}` : ""
    return `${r.client?.name ?? "A client"} answered “${r.title}”${on}`
  }
  if (!task) return `${who} sent you a notification`
  const clients =
    task.clients > 0 ? ` (${task.clients} ${task.clients === 1 ? "client" : "clients"})` : ""
  if (n.kind === "task_assigned") return `${who} assigned you “${task.title}”${clients}`
  if (n.kind === "task_mentioned") return `${who} mentioned you on ${taskNumber(task.number)}`
  return `${who} commented on ${taskNumber(task.number)} “${task.title}”`
}

function hrefFor(n: NotificationItem) {
  if ((n.kind === "onboarding_opened" || n.kind === "onboarding_submitted") && n.client) {
    return clientHref(n.client.slug, "onboarding")
  }
  if (n.kind === "research_finished" && n.client)
    return `${clientHref(n.client.slug, "rankings")}?tab=research`
  if (n.kind === "dfs_low_balance") return "/dashboard"
  if (n.kind === "cost_spike" || n.kind === "cost_x_spend" || n.kind === "cost_over_budget") return "/costs"
  if ((n.kind === "backlinks_found" || n.kind === "backlinks_failed") && n.client) {
    return `${clientHref(n.client.slug, "backlinks")}?tab=review`
  }
  if ((n.kind === "ai_visibility_ready" || n.kind === "ai_visibility_failed") && n.client) {
    return clientHref(n.client.slug, "ai-visibility")
  }
  if (n.kind === "site_connection_problem" && n.client) return clientHref(n.client.slug, "connections")
  if (n.kind === "content_removed" && n.client) return `${clientHref(n.client.slug, "content")}?tab=articles&status=removed`
  if (n.kind === "content_removal_check" && n.client) return `${clientHref(n.client.slug, "content")}?tab=articles`
  if (n.kind === "keyword_dropped" && n.client) return `${clientHref(n.client.slug, "rankings")}?tab=keywords&show=dropped`
  if (n.kind === "site_unreadable" && n.client) return `${clientHref(n.client.slug, "rankings")}?tab=site`
  if (n.kind === "rank_scan_finished" && n.client) return `${clientHref(n.client.slug, "rankings")}?tab=now`
  if (
    (n.kind === "content_failed" ||
      n.kind === "content_stuck" ||
      n.kind === "content_published" ||
      n.kind === "content_approved" ||
      n.kind === "content_changes" ||
      n.kind === "content_overdue" ||
      n.kind === "content_comment") &&
    n.client
  ) {
    const base = clientHref(n.client.slug, "content")
    if (n.contentArticleId) return `${base}/articles/${n.contentArticleId}`
    return n.contentPostId ? `${base}/posts/${n.contentPostId}` : `${base}?tab=posts`
  }
  if (n.kind === "backlink_follow_up" && n.client) {
    return `${clientHref(n.client.slug, "backlinks")}?mode=manual&stage=open&who=me`
  }
  if (n.kind === "weekly_report_ready" || n.kind === "weekly_report_failed") {
    return n.client ? `${clientHref(n.client.slug, "backlinks")}/weekly-report` : "/weekly-links?reports=last"
  }
  if (n.kind === "weekly_links_due" && n.client) {
    return `${clientHref(n.client.slug, "backlinks")}?mode=manual&links=weekly&tab=week`
  }
  if (n.kind === "backlink_gone" && n.client) {
    return `${clientHref(n.client.slug, "backlinks")}?mode=report&view=all`
  }
  if ((n.kind === "report_ready" || n.kind === "report_failed") && n.client) {
    return clientHref(n.client.slug, "report")
  }
  if ((n.kind === "client_deleting" || n.kind === "client_delete_failed") && n.client) {
    return clientHref(n.client.slug, "")
  }
  if (n.kind === "review_low" && n.client) return `${clientHref(n.client.slug, "reviews")}?show=unreplied`
  if (n.kind === "review_feedback" && n.client) return `${clientHref(n.client.slug, "reviews")}?tab=feedback`
  if (n.socialAccount?.client) return clientHref(n.socialAccount.client.slug, "connections")
  if (n.request?.client) {
    return `${clientHref(n.request.client.slug, "requests")}?request=${n.request.number}`
  }
  return n.task ? `/tasks?task=${n.task.number}` : "/tasks"
}

/** Header bell: latest notifications, refreshed on focus and every minute. */
export function NotificationsBell() {
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  // Set when data loads, never during render (Cache Components prerenders this).
  const [now, setNow] = useState<Date | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" })
      if (!res.ok) return
      const body = (await res.json()) as { items: NotificationItem[]; unread: number }
      setItems(body.items)
      setUnread(body.unread)
      setNow(new Date())
    } catch {
      // Offline or signed out: keep what we have.
    }
  }, [])

  useEffect(() => {
    const first = window.setTimeout(load, 0)
    const timer = window.setInterval(load, 60_000)
    window.addEventListener("focus", load)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      window.removeEventListener("focus", load)
    }
  }, [load])

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (next && unread > 0) {
      setUnread(0)
      void markNotificationsRead()
    }
    if (!next) {
      const now = new Date().toISOString()
      setItems((list) => list.map((n) => (n.readAt ? n : { ...n, readAt: now })))
    }
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell />
          {unread > 0 && (
            <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-sm bg-danger px-1 text-[10px] leading-4 font-semibold text-danger-foreground tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] p-0">
        <div className="border-b px-4 py-3 font-heading text-[15px] font-semibold">
          Notifications
        </div>
        {items.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Nothing yet. Assignments, @mentions, client answers and broken connections show up here.
          </p>
        ) : (
          <ul className="max-h-[420px] overflow-y-auto">
            {items.map((n) => (
              <li key={n.id} className="border-b last:border-b-0">
                <Link
                  href={hrefFor(n)}
                  onClick={() => onOpenChange(false)}
                  className="flex gap-3 px-4 py-3 text-sm hover:bg-muted"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      n.readAt ? "bg-transparent" : "bg-primary",
                    )}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span>{describe(n)}</span>
                    <span className="text-xs text-muted-foreground">
                      {now ? formatRelative(n.createdAt, now) : null}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
