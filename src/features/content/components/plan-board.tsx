"use client"

import { ArticleGaps } from "@/features/keyword-roles/components/article-gaps"
import type { ArticleGap } from "@/features/keyword-roles/queries"
import { ChevronLeft, ChevronRight, FileText, Lightbulb, Plus, Send, Trash2 } from "@/components/icons"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { PlatformLogo } from "@/components/brand/platform-icons"
import { StatusDot, StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { STATUS_META, type ContentStatus, type PostPlatform } from "../constants"
import type { ApprovalMode } from "../queries"
import { deleteIdea, requestApproval, rescheduleContent, saveIdea, setContentMeta, startIdea } from "../upgrade-actions"
import { APPROVAL_META, IDEA_KIND_LABEL, IDEA_KINDS, labelDotStyle, type Approval, type IdeaKind } from "../upgrade-constants"
import type { Label, Member } from "../upgrade-queries"

/**
 * The Plan tab (docs/plans/content-upgrade/00-plan.md, features 1 and 3): the month as a list
 * against the client's targets, or as a calendar where drafts, scheduled posts and ideas can be
 * dragged to another day. A click opens a side panel instead of leaving the page.
 */

export type PlanItem = {
  kind: "post" | "article" | "idea"
  id: string
  /** The day it sits on, in the client's time zone (null: no date yet). */
  day: string | null
  /** "9:00 AM" in the client's time zone, when it has a time. */
  time: string | null
  title: string
  status: ContentStatus | "idea"
  approval: Approval
  platforms: PostPlatform[]
  /** What it counts as on the plan. */
  slot: IdeaKind
  labelId: string | null
  assigneeId: string | null
  /** The full editor (posts and articles). */
  href: string | null
  /** Can be dragged to another day. */
  movable: boolean
  note: string | null
}

export type PlanNav = { prev: string; next: string; today: string; list: string; month: string; week: string }

type Props = {
  clientId: string
  view: "list" | "month" | "week"
  title: string
  /** The days the calendar shows, yyyy-mm-dd. */
  days: string[]
  /** The month the list and the targets are about, yyyy-mm-01. */
  month: string
  today: string
  items: PlanItem[]
  labels: Label[]
  team: Member[]
  keywords: { id: string; phrase: string }[]
  /** Article keywords with no article or idea yet (docs/plans/keyword-roles). */
  articleGaps?: ArticleGap[]
  targets: { article: number; gbp_post: number }
  done: { article: number; gbp_post: number }
  approvalPosts: ApprovalMode
  approvalArticles: ApprovalMode
  canWrite: boolean
  nav: PlanNav
  newPostHref: string
  newArticleHref: string
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const dayNumber = (d: string) => Number(d.slice(8))
const longDay = (d: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`))

const toneOf = (it: PlanItem) => (it.status === "idea" ? "neutral" : it.approval === "changes_requested" ? "danger" : it.approval === "pending" ? "warning" : STATUS_META[it.status].tone)
const stateLabel = (it: PlanItem) =>
  it.status === "idea" ? "Idea" : it.status === "draft" && it.approval !== "none" ? APPROVAL_META[it.approval].label : STATUS_META[it.status].label

const without = (m: Record<string, string>, key: string) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== key))

type Filter = { kind: "all" | "post" | "article" | "idea"; label: string; state: "all" | "open" | "waiting" | "published" | "attention" }

export function PlanBoard(p: Props) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [filter, setFilter] = useState<Filter>({ kind: "all", label: "all", state: "all" })
  // A dragged item shows on its new day at once; the entry is dropped when the server answers.
  const [moved, setMoved] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const keyOf = (it: PlanItem) => `${it.kind}-${it.id}`
  const items = useMemo(
    () =>
      p.items
        .map((it) => (moved[keyOf(it)] ? { ...it, day: moved[keyOf(it)] } : it))
        .filter((it) => filter.kind === "all" || it.kind === filter.kind)
        .filter((it) => filter.label === "all" || it.labelId === filter.label)
        .filter((it) =>
          filter.state === "all"
            ? true
            : filter.state === "open"
              ? it.status === "idea" || it.status === "draft"
              : filter.state === "waiting"
                ? it.approval === "pending" && it.status === "draft"
                : filter.state === "published"
                  ? it.status === "published"
                  : it.status === "failed" || it.status === "partial" || it.approval === "changes_requested",
        ),
    [p.items, moved, filter],
  )
  const current = open ? (p.items.find((it) => keyOf(it) === open) ?? null) : null
  const refresh = () => startTransition(() => router.refresh())

  const move = async (it: PlanItem, day: string) => {
    if (!it.movable || it.day === day) return
    const key = keyOf(it)
    setMoved((m) => ({ ...m, [key]: day }))
    const r = await rescheduleContent(it.kind, it.id, day, p.clientId)
    if (!r.ok) {
      toast.error(r.error, { duration: 10_000 })
      setMoved((m) => without(m, key))
      return
    }
    toast.success(`Moved to ${longDay(day)}`)
    refresh()
    // The fresh data carries the new day; the local override is no longer needed.
    window.setTimeout(() => setMoved((m) => without(m, key)), 1500)
  }

  const filtered = filter.kind !== "all" || filter.label !== "all" || filter.state !== "all"

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon" className="size-8">
            <Link href={p.nav.prev} scroll={false} aria-label="Previous">
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant="outline" size="icon" className="size-8">
            <Link href={p.nav.next} scroll={false} aria-label="Next">
              <ChevronRight />
            </Link>
          </Button>
          <h2 className="ml-2 text-[15px] font-semibold tracking-tight">{p.title}</h2>
          <Button asChild variant="ghost" size="sm" className="ml-1">
            <Link href={p.nav.today} scroll={false}>
              Today
            </Link>
          </Button>
        </div>
        <div role="radiogroup" aria-label="View" className="flex rounded-lg border bg-card p-0.5">
          {(
            [
              ["list", "Plan", p.nav.list],
              ["month", "Month", p.nav.month],
              ["week", "Week", p.nav.week],
            ] as const
          ).map(([v, label, href]) => (
            <Link
              key={v}
              role="radio"
              aria-checked={p.view === v}
              href={href}
              scroll={false}
              className={cn("h-7 rounded-md px-2.5 text-sm leading-7", p.view === v ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
            >
              {label}
            </Link>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-1">
          {(
            [
              ["all", "Everything"],
              ["post", "Posts"],
              ["article", "Articles"],
              ["idea", "Ideas"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={filter.kind === k}
              onClick={() => setFilter((f) => ({ ...f, kind: k }))}
              className={cn(
                "h-7 rounded-md border px-2 text-xs transition-colors",
                filter.kind === k ? "border-foreground/40 bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <Select value={filter.state} onValueChange={(v) => setFilter((f) => ({ ...f, state: v as Filter["state"] }))}>
          <SelectTrigger size="sm" className="h-7 w-[170px] text-xs" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any status</SelectItem>
            <SelectItem value="open">Ideas and drafts</SelectItem>
            {(p.approvalPosts !== "off" || p.approvalArticles !== "off") && <SelectItem value="waiting">Waiting on client</SelectItem>}
            <SelectItem value="published">Published</SelectItem>
            <SelectItem value="attention">Needs attention</SelectItem>
          </SelectContent>
        </Select>
        {p.labels.length > 0 && (
          <Select value={filter.label} onValueChange={(v) => setFilter((f) => ({ ...f, label: v }))}>
            <SelectTrigger size="sm" className="h-7 w-[160px] text-xs" aria-label="Label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any label</SelectItem>
              {p.labels.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  <span className="flex items-center gap-2">
                    <span className="size-2 rounded-full" style={labelDotStyle(l.slot)} aria-hidden />
                    {l.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {filtered && (
          <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setFilter({ kind: "all", label: "all", state: "all" })}>
            Clear filters
          </button>
        )}
      </div>

      {p.view === "list" ? (
        <PlanList {...p} items={items} filtered={filtered} onOpen={setOpen} refresh={refresh} />
      ) : (
        <>
          {/* Grid (tablet and up) */}
          <div className="hidden overflow-hidden rounded-lg border bg-card md:block">
            <div className="grid grid-cols-7 border-b bg-muted/40 text-xs text-muted-foreground">
              {WEEKDAYS.map((d) => (
                <div key={d} className="px-2 py-1.5">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {p.days.map((d, i) => {
                const list = items.filter((it) => it.day === d).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""))
                const out = p.view === "month" && d.slice(0, 7) !== p.month.slice(0, 7)
                const cap = p.view === "week" ? 20 : 4
                return (
                  <div
                    key={d}
                    onDragOver={(e) => {
                      if (!p.canWrite || d < p.today) return
                      e.preventDefault()
                      setDragOver(d)
                    }}
                    onDragLeave={() => setDragOver((v) => (v === d ? null : v))}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragOver(null)
                      const it = p.items.find((x) => keyOf(x) === e.dataTransfer.getData("text/plain"))
                      if (it) void move(it, d)
                    }}
                    className={cn(
                      "group flex flex-col gap-1 border-b p-1.5 transition-colors",
                      i % 7 !== 6 && "border-r",
                      p.view === "week" ? "min-h-[320px]" : "min-h-[112px]",
                      out && "bg-muted/30",
                      dragOver === d && "bg-brand-soft",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          "grid size-6 place-items-center rounded-full text-xs tabular-nums",
                          d === p.today ? "bg-foreground font-semibold text-background" : out ? "text-muted-foreground/60" : "text-muted-foreground",
                        )}
                      >
                        {dayNumber(d)}
                      </span>
                      {p.canWrite && d >= p.today && (
                        <Link
                          href={`${p.newPostHref}?date=${d}`}
                          className="grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"
                          aria-label={`New post on ${longDay(d)}`}
                        >
                          <Plus className="size-3.5" />
                        </Link>
                      )}
                    </div>
                    <ul className="flex flex-col gap-1">
                      {list.slice(0, cap).map((it) => (
                        <li key={keyOf(it)}>
                          <Chip item={it} labels={p.labels} draggable={p.canWrite && it.movable} onOpen={() => setOpen(keyOf(it))} />
                        </li>
                      ))}
                      {list.length > cap && (
                        <li>
                          <Popover>
                            <PopoverTrigger className="px-1 text-xs text-muted-foreground hover:underline">{list.length - cap} more</PopoverTrigger>
                            <PopoverContent align="start" className="flex w-[280px] flex-col gap-1">
                              <p className="text-xs font-medium">{longDay(d)}</p>
                              {list.map((it) => (
                                <Chip key={keyOf(it)} item={it} labels={p.labels} draggable={false} onOpen={() => setOpen(keyOf(it))} />
                              ))}
                            </PopoverContent>
                          </Popover>
                        </li>
                      )}
                    </ul>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Agenda (phones) */}
          <div className="md:hidden">
            {p.days.every((d) => !items.some((it) => it.day === d)) ? (
              <p className="rounded-lg border bg-card px-4 py-8 text-center text-sm text-muted-foreground">Nothing planned in this {p.view}.</p>
            ) : (
              <ol className="flex flex-col gap-4">
                {p.days
                  .filter((d) => items.some((it) => it.day === d))
                  .map((d) => (
                    <li key={d} className="flex flex-col gap-1.5">
                      <h3 className={cn("text-xs font-medium", d === p.today ? "text-foreground" : "text-muted-foreground")}>{longDay(d)}</h3>
                      {items
                        .filter((it) => it.day === d)
                        .map((it) => (
                          <Chip key={keyOf(it)} item={it} labels={p.labels} draggable={false} large onOpen={() => setOpen(keyOf(it))} />
                        ))}
                    </li>
                  ))}
              </ol>
            )}
          </div>
          {p.canWrite && <p className="hidden text-xs text-muted-foreground md:block">Drag a draft, a scheduled post or an idea to another day. Click one to see it.</p>}
        </>
      )}

      <Sheet open={Boolean(current)} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[440px]">
          {current && (
            <Peek
              key={keyOf(current)}
              item={current}
              {...p}
              busy={busy}
              run={async (work, done) => {
                setBusy(true)
                try {
                  const r = await work()
                  if (!r.ok) return void toast.error(r.error, { duration: 10_000 })
                  if (done) toast.success(done)
                  refresh()
                  return true
                } finally {
                  setBusy(false)
                }
              }}
              onMove={(day) => void move(current, day)}
              close={() => setOpen(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function Chip({ item, labels, draggable, large = false, onOpen }: { item: PlanItem; labels: Label[]; draggable: boolean; large?: boolean; onOpen: () => void }) {
  const label = labels.find((l) => l.id === item.labelId)
  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", `${item.kind}-${item.id}`)
        e.dataTransfer.effectAllowed = "move"
      }}
      onClick={onOpen}
      title={`${stateLabel(item)}: ${item.title}`}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-md border bg-background px-1.5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
        large ? "h-10 px-3 text-sm" : "h-6 text-xs",
        item.kind === "idea" && "border-dashed text-muted-foreground",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
    >
      {item.kind === "idea" ? <Lightbulb className="size-3 shrink-0" aria-hidden /> : <StatusDot tone={toneOf(item)} />}
      {item.time && <span className="shrink-0 text-muted-foreground tabular-nums">{item.time}</span>}
      {item.kind === "article" ? (
        <FileText className="size-3 shrink-0 text-muted-foreground" aria-label="Article" />
      ) : item.platforms.length ? (
        <span className="flex shrink-0 -space-x-0.5">
          {[...new Set(item.platforms)].slice(0, 3).map((pl) => (
            <PlatformLogo key={pl} platform={pl} className="size-3" />
          ))}
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">{item.title}</span>
      {label && <span className="size-1.5 shrink-0 rounded-full" style={labelDotStyle(label.slot)} aria-label={label.name} />}
    </button>
  )
}

// ---------------------------------------------------------------------------
// The side panel
// ---------------------------------------------------------------------------

type Run = (work: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) => Promise<true | void>

function Peek({
  item,
  clientId,
  labels,
  team,
  today,
  canWrite,
  approvalPosts,
  approvalArticles,
  busy,
  run,
  onMove,
  close,
}: Props & { item: PlanItem; busy: boolean; run: Run; onMove: (day: string) => void; close: () => void }) {
  const router = useRouter()
  const [day, setDay] = useState(item.day ?? "")
  const mode = item.kind === "post" ? approvalPosts : item.kind === "article" ? approvalArticles : "off"
  const canAsk = canWrite && item.status === "draft" && mode !== "off" && (item.approval === "none" || item.approval === "changes_requested")

  return (
    <>
      <SheetHeader className="gap-2 border-b p-6 pr-12">
        <SheetDescription className="flex flex-wrap items-center gap-2">
          <StatusTag tone={toneOf(item)}>{stateLabel(item)}</StatusTag>
          <span>
            {item.kind === "idea" ? IDEA_KIND_LABEL[item.slot] : item.kind === "article" ? "Article" : "Post"}
            {item.day ? ` · ${longDay(item.day)}${item.time ? `, ${item.time}` : ""}` : " · no date yet"}
          </span>
        </SheetDescription>
        <SheetTitle className="text-base leading-snug break-words">{item.title}</SheetTitle>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
        {item.platforms.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {[...new Set(item.platforms)].map((pl) => (
              <PlatformLogo key={pl} platform={pl} className="size-4" />
            ))}
          </p>
        )}
        {item.note && <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm whitespace-pre-wrap">{item.note}</p>}

        {item.kind !== "idea" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              Label
              <Select value={item.labelId ?? "none"} disabled={!canWrite || busy} onValueChange={(v) => void run(() => setContentMeta(item.kind as "post" | "article", item.id, { labelId: v === "none" ? null : v }))}>
                <SelectTrigger className="w-full" aria-label="Label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No label</SelectItem>
                  {labels.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              Owner
              <Select value={item.assigneeId ?? "none"} disabled={!canWrite || busy} onValueChange={(v) => void run(() => setContentMeta(item.kind as "post" | "article", item.id, { assigneeId: v === "none" ? null : v }))}>
                <SelectTrigger className="w-full" aria-label="Owner">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nobody yet</SelectItem>
                  {team.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>
        )}

        {canWrite && item.movable && (
          <div className="flex items-end gap-2">
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              Move to
              <Input type="date" value={day} min={today} onChange={(e) => setDay(e.target.value)} className="w-[170px]" />
            </label>
            <Button variant="outline" size="sm" disabled={busy || !day || day === item.day} onClick={() => onMove(day)}>
              Move
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t px-6 py-4">
        {item.href && (
          <Button asChild>
            <Link href={item.href}>{item.status === "draft" || item.status === "scheduled" ? "Open to edit" : "Open"}</Link>
          </Button>
        )}
        {item.kind === "idea" && canWrite && (
          <Button
            disabled={busy}
            onClick={async () => {
              const r = await startIdea(item.id)
              if (!r.ok) return void toast.error(r.error)
              const base = window.location.pathname.replace(/\/+$/, "")
              router.push(`${base}/${r.data.kind === "article" ? "articles" : "posts"}/${r.data.id}`)
            }}
          >
            Start writing
          </Button>
        )}
        {canAsk && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const r = await requestApproval(clientId, item.kind === "post" ? { posts: [item.id] } : { articles: [item.id] })
                if (!r.ok) return r
                if (r.data.note) toast.warning(r.data.note, { duration: 15_000 })
                return { ok: true }
              }, "Sent to the client for approval.")
            }
          >
            <Send />
            Send for approval
          </Button>
        )}
        {item.kind === "idea" && canWrite && (
          <Button
            variant="ghost"
            className="text-danger hover:text-danger"
            disabled={busy}
            onClick={async () => {
              if (await run(() => deleteIdea(item.id), "Idea removed.")) close()
            }}
          >
            <Trash2 />
            Remove idea
          </Button>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// The month as a list, against the targets
// ---------------------------------------------------------------------------

function PlanList({
  clientId,
  month,
  items,
  targets,
  done,
  labels,
  keywords,
  articleGaps = [],
  canWrite,
  filtered,
  onOpen,
  refresh,
  newPostHref,
  newArticleHref,
}: Props & { filtered: boolean; onOpen: (key: string) => void; refresh: () => void }) {
  const inMonth = items.filter((it) => (it.day ?? month).slice(0, 7) === month.slice(0, 7))
  const groups: { slot: IdeaKind; title: string; target: number | null; done: number | null }[] = [
    { slot: "article", title: "Articles", target: targets.article, done: done.article },
    { slot: "gbp_post", title: "Google posts", target: targets.gbp_post, done: done.gbp_post },
    { slot: "social_post", title: "Social posts", target: null, done: null },
  ]
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => {
        const list = inMonth.filter((it) => it.slot === g.slot).sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999"))
        const live = list.filter((it) => it.status !== "published" && it.status !== "cancelled").length
        // Slots nobody has claimed yet: the target minus what is published or on its way.
        const toPlan = g.target ? Math.max(0, g.target - (g.done ?? 0) - live) : 0
        return (
          <section key={g.slot} className="overflow-hidden rounded-lg border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2">
              <h3 className="text-sm font-semibold">{g.title}</h3>
              <p className="text-xs text-muted-foreground tabular-nums">
                {g.target ? (
                  <>
                    <span className="font-medium text-foreground">{formatNumber(g.done ?? 0)}</span> of {formatNumber(g.target)} published · {formatNumber(live)} on the way
                    {toPlan > 0 && !filtered && <span className="text-warning"> · {formatNumber(toPlan)} still to plan</span>}
                  </>
                ) : (
                  <>{formatNumber(list.length)} this month</>
                )}
              </p>
            </header>
            {g.target ? (
              <div className="h-1 bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={g.target} aria-valuenow={Math.min(g.done ?? 0, g.target)} aria-label={`${g.title} published`}>
                <div className="h-full bg-success-dot" style={{ width: `${Math.min(100, ((g.done ?? 0) / g.target) * 100)}%` }} />
              </div>
            ) : null}
            {list.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">
                {filtered ? "Nothing matches the filters." : g.target ? `Nothing planned yet. Add ${g.target === 1 ? "an idea" : "ideas"} for this month, or start writing.` : "Nothing planned this month."}
              </p>
            ) : (
              <ul className="divide-y">
                {list.map((it) => {
                  const label = labels.find((l) => l.id === it.labelId)
                  return (
                    <li key={`${it.kind}-${it.id}`}>
                      <button type="button" onClick={() => onOpen(`${it.kind}-${it.id}`)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left text-sm transition-colors hover:bg-muted/40">
                        <span className="w-[104px] shrink-0 text-muted-foreground tabular-nums">{it.day ? longDay(it.day) : "No date"}</span>
                        {it.kind === "idea" ? (
                          <Lightbulb className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : it.kind === "article" ? (
                          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : (
                          <span className="flex shrink-0 -space-x-0.5">
                            {[...new Set(it.platforms)].slice(0, 3).map((pl) => (
                              <PlatformLogo key={pl} platform={pl} className="size-4" />
                            ))}
                          </span>
                        )}
                        <span className={cn("min-w-0 flex-1 truncate", it.kind === "idea" && "text-muted-foreground")}>{it.title}</span>
                        {label && (
                          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="size-2 rounded-full" style={labelDotStyle(label.slot)} aria-hidden />
                            {label.name}
                          </span>
                        )}
                        <StatusTag tone={toneOf(it)}>{stateLabel(it)}</StatusTag>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
      {canWrite && !filtered && <ArticleGaps clientId={clientId} month={month} gaps={articleGaps} onPlanned={refresh} />}
      {canWrite && <IdeaForm clientId={clientId} month={month} keywords={keywords} refresh={refresh} newPostHref={newPostHref} newArticleHref={newArticleHref} />}
    </div>
  )
}

function IdeaForm({
  clientId,
  month,
  keywords,
  refresh,
  newPostHref,
  newArticleHref,
}: {
  clientId: string
  month: string
  keywords: { id: string; phrase: string }[]
  refresh: () => void
  newPostHref: string
  newArticleHref: string
}) {
  const [kind, setKind] = useState<IdeaKind>("article")
  const [title, setTitle] = useState("")
  const [day, setDay] = useState("")
  const [keyword, setKeyword] = useState("none")
  const [busy, setBusy] = useState(false)
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-dashed bg-card p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!title.trim()) return
        setBusy(true)
        const r = await saveIdea(clientId, { kind, title, month, plannedOn: day || null, keywordId: keyword === "none" ? null : keyword, assigneeId: null, labelId: null, note: null })
        setBusy(false)
        if (!r.ok) return void toast.error(r.error)
        setTitle("")
        setDay("")
        setKeyword("none")
        toast.success("Idea added to the plan")
        refresh()
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Lightbulb className="size-4 text-muted-foreground" aria-hidden />
          Add an idea for this month
        </h3>
        <span className="text-xs text-muted-foreground">
          Ready to write?{" "}
          <Link className="underline" href={newArticleHref}>
            New article
          </Link>{" "}
          ·{" "}
          <Link className="underline" href={newPostHref}>
            New post
          </Link>
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Select value={kind} onValueChange={(v) => setKind(v as IdeaKind)}>
          <SelectTrigger className="w-[150px]" aria-label="What it is">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {IDEA_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {IDEA_KIND_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Working title, e.g. How often should a pool be serviced?" aria-label="Working title" className="min-w-[220px] flex-1" />
        <Input type="date" value={day} min={month} max={last} onChange={(e) => setDay(e.target.value)} aria-label="Planned day (optional)" className="w-[160px]" />
        {kind === "article" && keywords.length > 0 && (
          <Select value={keyword} onValueChange={setKeyword}>
            <SelectTrigger className="w-[200px]" aria-label="Keyword (optional)">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No keyword yet</SelectItem>
              {keywords.slice(0, 200).map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  {k.phrase}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button type="submit" variant="outline" disabled={busy || !title.trim()}>
          <Plus />
          Add idea
        </Button>
      </div>
    </form>
  )
}
