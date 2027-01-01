"use client"

import { ArrowRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Plus, Sparkles, TriangleAlert } from "@/components/icons"
import Link from "next/link"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { addDays } from "@/lib/dates"
import { cn } from "@/lib/utils"
import type { LoginOption, MemberOption } from "../../manual/queries"
import { formatPlainDay } from "../../manual/components/bits"
import { addPinLink, moveWeeklyPosts, suggestPostText } from "../actions"
import { POST_STATUS_META, POST_TYPE_LABELS } from "../constants"
import { ofGoal } from "../goal"
import { nextWeekOf, type SharePage } from "../plan"
import { needsQuestion } from "../post-text"
import type { PinToAdd, WeeklyPost, WeeklySite } from "../queries"
import { ON_TOPIC_SHARE, weekLabel, weekMix, weekStart } from "../week"
import { PlanDialog } from "./plan-dialog"
import { PostSheet } from "./post-sheet"
import { WorkSheet } from "./work-sheet"

const COLUMNS =
  "@3xl:grid-cols-[8rem_minmax(0,1.1fr)_minmax(0,1.7fr)_minmax(0,0.8fr)_6rem_2rem]"

/** Manual Search → Weekly → This week: one line per post, worked until its live link is pasted. */
export function WeekView({
  clientId,
  href,
  week,
  today,
  posts,
  sites,
  pages,
  pins,
  logins,
  members,
  who,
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
  /** What the client has to share, the newest first. */
  pages: SharePage[]
  /** Pins published from Content that aren't in the report yet. */
  pins: PinToAdd[]
  logins: LoginOption[]
  members: MemberOption[]
  /** Who usually does this client's posts. */
  who: string | null
  memberId: string
  website: string | null
  target: number
  canWork: boolean
}) {
  /** The line that is open: worked on, or changed. `id` null: a new line. */
  const [open, setOpen] = useState<{ id: string | null; edit: boolean } | null>(null)
  const [planning, setPlanning] = useState(false)
  const [writing, setWriting] = useState<{ done: number; of: number } | null>(null)
  const [pending, startTransition] = useTransition()
  const byId = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites])
  const rows = posts.filter((p) => p.weekStart === week)
  const mix = weekMix(
    rows.map((p) => ({ ...p, onTopic: ((p.siteId && byId.get(p.siteId)?.topicFit) || 0) >= 4 })),
  )
  const active = sites.filter((s) => s.status === "active")
  const current = weekStart(today)
  const weekHref = (w: string) => (w === current ? href : `${href}&week=${w}`)
  const post = open?.id ? (posts.find((p) => p.id === open.id) ?? null) : null
  const unfinished = (p: WeeklyPost) => p.status === "planned" || p.status === "doing"
  const late = week === current ? posts.filter((p) => p.weekStart < current && unfinished(p)) : []
  const noText = rows.filter((p) => unfinished(p) && !p.draft)
  const toWrite = noText.filter((p) => p.siteId && !needsQuestion(p))
  const mayPlan = canWork && active.length > 0 && week >= current && week <= addDays(current, 56)
  const newLine = () => setOpen({ id: null, edit: true })

  function move(ids: string[], to: string) {
    startTransition(async () => {
      const r = await moveWeeklyPosts(clientId, ids, to)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      const { moved } = r.data
      const text = `Moved ${moved} ${moved === 1 ? "line" : "lines"} to the week of ${weekLabel(to)}.`
      if (moved < ids.length) toast.warning(`${text} The others belong to someone else.`)
      else toast.success(text)
    })
  }

  function addPin(id: string) {
    startTransition(async () => {
      const r = await addPinLink(id)
      if (r.ok) toast.success("Added to the report. It counts once.")
      else toast.error(r.error)
    })
  }

  /** One text after the other, so each is different from the ones before it. */
  async function writeTexts() {
    setWriting({ done: 0, of: toWrite.length })
    let written = 0
    try {
      for (const [i, p] of toWrite.entries()) {
        const r = await suggestPostText(clientId, p.id, null)
        if (!r.ok) {
          toast.error(`${p.siteName}: ${r.error}`)
          break
        }
        written++
        setWriting({ done: i + 1, of: toWrite.length })
      }
    } catch {
      toast.error("The writing stopped. Try again for the rest.")
    } finally {
      setWriting(null)
    }
    if (written) toast.success(`Wrote ${written} ${written === 1 ? "text" : "texts"}. Read each one before it's posted.`)
  }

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
            {target > 0 ? ofGoal(mix.done, target) : `${mix.done} of ${mix.lines}`} done · On-topic {mix.onTopic} of {mix.lines}
          </p>
        )}
        {canWork && active.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            {(toWrite.length > 0 || writing) && (
              <Button variant="outline" onClick={() => void writeTexts()} disabled={Boolean(writing)}>
                <Sparkles />
                {writing
                  ? `Writing ${Math.min(writing.done + 1, writing.of)} of ${writing.of}…`
                  : `Suggest ${toWrite.length} ${toWrite.length === 1 ? "text" : "texts"}`}
              </Button>
            )}
            <Button variant={mayPlan ? "outline" : "default"} onClick={newLine}>
              <Plus /> Add a line
            </Button>
            {mayPlan && (
              <Button onClick={() => setPlanning(true)}>
                <CalendarDays /> {week === current ? "Plan this week" : "Plan the week"}
              </Button>
            )}
          </div>
        )}
      </div>

      {canWork && late.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info">
          <p>
            {late.length} {late.length === 1 ? "line from an earlier week isn't" : "lines from earlier weeks aren't"} finished:{" "}
            {late
              .slice(0, 3)
              .map((p) => p.siteName)
              .join(", ")}
            {late.length > 3 && ", …"}
          </p>
          <Button size="sm" variant="outline" onClick={() => move(late.slice(0, 50).map((p) => p.id), current)} disabled={pending}>
            Move to this week
          </Button>
        </div>
      )}
      {canWork && week === current && pins.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info">
          <p>
            {pins.length} {pins.length === 1 ? "Pin" : "Pins"} published from Content {pins.length === 1 ? "isn't" : "aren't"} in the
            report yet:
          </p>
          <ul className="flex flex-col gap-1.5">
            {pins.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">
                  <a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium underline">
                    {x.title}
                  </a>{" "}
                  · {formatPlainDay(x.publishedOn)}
                </span>
                <Button size="sm" variant="outline" onClick={() => addPin(x.id)} disabled={pending}>
                  Add it
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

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
                : mayPlan
                  ? "Plan this week picks the sites and what to share for you. Then open each line: copy the text, post it, and paste the live link. It counts for the month."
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
              mayPlan && (
                <Button onClick={() => setPlanning(true)}>
                  <CalendarDays /> {week === current ? "Plan this week" : "Plan the week"}
                </Button>
              )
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
            <span className="sr-only">Move</span>
          </div>
          <ul className="divide-y">
            {rows.map((p) => {
              const s = p.siteId ? byId.get(p.siteId) : undefined
              const isLate = p.dueOn && p.dueOn < today && unfinished(p)
              const to = nextWeekOf(p.weekStart, current)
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
                      onClick={() => setOpen({ id: p.id, edit: false })}
                      className="line-clamp-2 text-left outline-none after:absolute after:inset-0 hover:underline focus-visible:underline"
                    >
                      {p.title || p.brief || "Nothing written yet"}
                    </button>
                    {unfinished(p) && (
                      <span className={cn("block text-xs", p.draftNotes.length ? "text-warning" : "text-muted-foreground")}>
                        {p.draftNotes.length
                          ? "Text to check"
                          : p.draft
                            ? "Text ready"
                            : needsQuestion(p)
                              ? "Needs a question from the site"
                              : "No text yet"}
                      </span>
                    )}
                  </span>
                  <span className="text-[13px]">
                    {p.assignedTo?.name ?? <span className="text-muted-foreground">Nobody yet</span>}
                    {p.dueOn && (
                      <span className={cn("block text-xs", isLate ? "text-warning" : "text-muted-foreground")}>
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
                  {canWork && unfinished(p) && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="absolute top-2 right-2 z-10 @3xl:static @3xl:-my-1"
                      onClick={() => move([p.id], to)}
                      disabled={pending}
                      aria-label={`Move ${p.siteName} to ${to === current ? "this" : "next"} week`}
                      title={to === current ? "Move to this week" : "Move to next week"}
                    >
                      <ArrowRight />
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {planning && (
        <PlanDialog
          clientId={clientId}
          week={week}
          today={today}
          posts={posts}
          sites={sites}
          pages={pages}
          website={website}
          members={members}
          who={who}
          target={target}
          onClose={() => setPlanning(false)}
        />
      )}
      {open?.edit && (!open.id || post) && (
        <PostSheet
          key={open.id ?? `new-${week}`}
          post={post}
          clientId={clientId}
          week={post?.weekStart ?? week}
          posts={posts}
          sites={sites}
          pages={pages}
          members={members}
          memberId={memberId}
          website={website}
          onSaved={(id) => setOpen({ id, edit: false })}
          onClose={() => setOpen(post ? { id: post.id, edit: false } : null)}
        />
      )}
      {open && !open.edit && post && (
        <WorkSheet
          key={post.id}
          post={post}
          clientId={clientId}
          today={today}
          posts={posts}
          site={(post.siteId && byId.get(post.siteId)) || null}
          logins={logins}
          memberId={memberId}
          canWork={canWork}
          onEdit={() => setOpen({ id: post.id, edit: true })}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  )
}
