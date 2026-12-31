"use client"

import { ArrowUpRight, ChevronLeft, ChevronRight, Plus, TriangleAlert } from "@/components/icons"
import Link from "next/link"
import { useMemo, useState } from "react"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { addDays } from "@/lib/dates"
import { cn } from "@/lib/utils"
import type { LoginOption, MemberOption } from "../../manual/queries"
import { formatPlainDay } from "../../manual/components/bits"
import { POST_STATUS_META, POST_TYPE_LABELS } from "../constants"
import type { WeeklyPost, WeeklySite } from "../queries"
import { ON_TOPIC_SHARE, weekLabel, weekMix, weekStart } from "../week"
import { PostSheet } from "./post-sheet"

const COLUMNS =
  "@3xl:grid-cols-[9rem_minmax(0,1.2fr)_minmax(0,1.6fr)_minmax(0,0.8fr)_7rem]"

/** Manual Search → Weekly → This week: one line per post, worked until its live link is pasted. */
export function WeekView({
  clientId,
  href,
  week,
  today,
  posts,
  sites,
  logins,
  members,
  memberId,
  website,
  target,
  canWork,
}: {
  clientId: string
  /** The tab's own address; &week= is added to it. */
  href: string
  /** The Monday shown. */
  week: string
  today: string
  /** Every weekly post of the client: other weeks decide when a site can be used again. */
  posts: WeeklyPost[]
  sites: WeeklySite[]
  logins: LoginOption[]
  members: MemberOption[]
  memberId: string
  website: string | null
  target: number
  canWork: boolean
}) {
  const [open, setOpen] = useState<string | "new" | null>(null)
  const byId = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites])
  const rows = posts.filter((p) => p.weekStart === week)
  const mix = weekMix(
    rows.map((p) => ({ ...p, onTopic: ((p.siteId && byId.get(p.siteId)?.topicFit) || 0) >= 4 })),
  )
  const active = sites.filter((s) => s.status === "active")
  const current = weekStart(today)
  const weekHref = (w: string) => (w === current ? href : `${href}&week=${w}`)
  const editing = open && open !== "new" ? (posts.find((p) => p.id === open) ?? null) : null

  return (
    <section className="@container flex flex-col gap-4" aria-label="The week's posts">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-1">
          <Button asChild size="icon-sm" variant="ghost">
            <Link href={weekHref(addDays(week, -7))} scroll={false} aria-label="The week before">
              <ChevronLeft />
            </Link>
          </Button>
          <h2 className="font-heading text-base font-semibold tabular-nums">Week of {weekLabel(week)}</h2>
          <Button asChild size="icon-sm" variant="ghost">
            <Link href={weekHref(addDays(week, 7))} scroll={false} aria-label="The week after">
              <ChevronRight />
            </Link>
          </Button>
          {week !== current && (
            <Button asChild size="sm" variant="ghost">
              <Link href={href} scroll={false}>
                This week
              </Link>
            </Button>
          )}
        </div>
        {rows.length > 0 && (
          <p className="text-sm text-muted-foreground tabular-nums">
            {mix.done} of {Math.max(target, mix.lines)} done · On-topic {mix.onTopic} of {mix.lines}
          </p>
        )}
        {canWork && active.length > 0 && (
          <Button className="ml-auto" onClick={() => setOpen("new")}>
            <Plus /> Add a line
          </Button>
        )}
      </div>

      {mix.low && (
        <p className="flex items-start gap-1.5 text-[13px] text-warning">
          <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
          Less than {Math.round(ON_TOPIC_SHARE * 100)}% of this week&apos;s posts are on sites about the client&apos;s
          subject. Choose a High relevance site for the next line.
        </p>
      )}

      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-5 text-sm">
          <div className="flex flex-col gap-1">
            <p className="font-medium">{active.length === 0 ? "No sites to post on yet" : "Nothing planned for this week"}</p>
            <p className="max-w-[68ch] text-muted-foreground">
              {active.length === 0
                ? "Approve weekly sites in Standard or AI Search, pick some from the catalog, or add one by hand. Then each week's posts are planned and kept here."
                : "Add a line for each post: the site, what to post and who does it. Paste the live link when it's up, and it counts for the month."}
            </p>
          </div>
          {canWork &&
            (active.length === 0 ? (
              <Button asChild>
                <Link href={href.replace("tab=week", "tab=catalog")}>
                  <Plus /> Add from catalog
                </Link>
              </Button>
            ) : (
              <Button onClick={() => setOpen("new")}>
                <Plus /> Add a line
              </Button>
            ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div
            className={cn(
              "hidden gap-3 bg-muted px-4 py-2 text-xs font-medium text-muted-foreground @3xl:grid",
              COLUMNS,
            )}
          >
            <span>Type</span>
            <span>Site</span>
            <span>What to post</span>
            <span>Who</span>
            <span>Status</span>
          </div>
          <ul className="divide-y">
            {rows.map((p) => {
              const s = p.siteId ? byId.get(p.siteId) : undefined
              const late = p.dueOn && p.dueOn < today && (p.status === "planned" || p.status === "doing")
              return (
                <li
                  key={p.id}
                  className={cn(
                    "relative grid grid-cols-1 items-start gap-x-3 gap-y-1 px-4 py-3 text-sm hover:bg-muted/60",
                    COLUMNS,
                  )}
                >
                  <span className="text-[13px] text-muted-foreground">{POST_TYPE_LABELS[p.type]}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{p.siteName}</span>
                    {s && s.site !== p.siteName && <span className="text-xs text-muted-foreground">{s.site}</span>}
                  </span>
                  <span className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setOpen(p.id)}
                      className="line-clamp-2 text-left outline-none after:absolute after:inset-0 hover:underline focus-visible:underline"
                    >
                      {p.title || p.brief || "Nothing written yet"}
                    </button>
                  </span>
                  <span className="text-[13px]">
                    {p.assignedTo?.name ?? <span className="text-muted-foreground">Nobody yet</span>}
                    {p.dueOn && (
                      <span className={cn("block text-xs", late ? "text-warning" : "text-muted-foreground")}>
                        Due {formatPlainDay(p.dueOn)}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-col items-start gap-0.5">
                    <StatusTag tone={POST_STATUS_META[p.status].tone}>{POST_STATUS_META[p.status].label}</StatusTag>
                    {p.liveUrl && (
                      <a
                        href={p.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="relative z-10 inline-flex items-center gap-0.5 text-xs text-brand hover:underline"
                      >
                        Open <ArrowUpRight className="size-3" aria-hidden />
                      </a>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <PostSheet
        key={`${open}-${week}`}
        open={open === "new" || Boolean(editing)}
        post={editing}
        clientId={clientId}
        week={editing?.weekStart ?? week}
        today={today}
        posts={posts}
        sites={sites}
        logins={logins}
        members={members}
        memberId={memberId}
        website={website}
        canWork={canWork}
        onCreated={setOpen}
        onClose={() => setOpen(null)}
      />
    </section>
  )
}
