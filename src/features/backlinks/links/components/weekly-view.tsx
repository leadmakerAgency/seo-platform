"use client"

import { ArrowUpRight, Check, GitCompareArrows, Play, RotateCcw, Search, X } from "@/components/icons"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { displayUrl, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Strength } from "../../components/bits"
import {
  COLUMN_HELP,
  HeadHelp,
  ListFilter,
  RELEVANCE_FILTERS,
  RelevanceTag,
  RowMenu,
  type RowAction,
} from "../../components/table-parts"
import { REJECT_LABELS } from "../../constants"
import { moveLinkKind, reviewWeeklySites, type WeeklyDecision } from "../actions"
import {
  FOUND_IN_LABELS,
  POST_TYPE_LABELS,
  relevanceBand,
  VERDICT_META,
  weeklyFilterLabel,
  type PostType,
  type SearchMode,
  type WeeklyList,
} from "../constants"
import { formatPlainDay } from "../../manual/components/bits"
import type { LoginOption } from "../../manual/queries"
import type { WeeklySite } from "../queries"
import { nextPossible } from "../week"
import { RejectWeeklyDialog } from "./weekly-dialogs"
import { WeeklySheet } from "./weekly-sheet"

const PAGE = 50

const FOUND_COLUMNS =
  "@3xl:grid-cols-[1.25rem_minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_6.5rem_6.5rem_minmax(0,1.3fr)_1.75rem]"
const POSTING_COLUMNS =
  "@3xl:grid-cols-[1.25rem_minmax(0,1.5fr)_minmax(0,1.1fr)_5.5rem_5.5rem_6.5rem_6.5rem_minmax(0,0.9fr)_1.75rem]"

const DONE: Record<Exclude<WeeklyDecision, "reject">, string> = {
  approve: "Approved",
  restore: "Moved back",
  promote: "Moved to the top list",
  pause: "Paused",
  resume: "Posting again",
}

const EMPTY: Record<WeeklyList, string> = {
  review: "Nothing waiting for review.",
  more: "Nothing here.",
  approved: "Nothing approved yet.",
  paused: "Nothing paused.",
  rejected: "Nothing rejected.",
  hidden: "Nothing hidden.",
}

export const siteCount = (n: number) => `${formatNumber(n)} ${n === 1 ? "site" : "sites"}`

/** One list of a Weekly tab: filters, the table, bulk actions and the site panel. */
export function WeeklyView({
  clientId,
  sites,
  list,
  mode,
  canWork,
  work,
}: {
  clientId: string
  sites: WeeklySite[]
  list: WeeklyList
  mode: SearchMode
  canWork: boolean
  /** Manual Search: when each site was last used, for the posting columns, and the client's logins. */
  work?: { last: Record<string, string>; today: string; logins: LoginOption[] }
}) {
  // Sites the client posts on show when they can be used again instead of why they were chosen.
  const posting = work && (list === "approved" || list === "paused") ? work : null
  const [query, setQuery] = useState("")
  const [type, setType] = useState<PostType | "all">("all")
  const [relevance, setRelevance] = useState<(typeof RELEVANCE_FILTERS)[number] | "all">("all")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<string[] | null>(null)
  const [shown, setShown] = useState(PAGE)
  const [pending, startTransition] = useTransition()

  const types = useMemo(() => [...new Set(sites.flatMap((s) => s.postTypes))].sort(), [sites])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rank = (s: WeeklySite) => (mode === "standard" ? s.rankStandard : mode === "ai" ? s.rankAi : null) ?? 99
    return sites
      .filter(
        (s) =>
          (type === "all" || s.postTypes.includes(type)) &&
          (relevance === "all" || relevanceBand(s.topicFit)?.label === relevance) &&
          (!q || s.name.toLowerCase().includes(q) || s.site.includes(q)),
      )
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          (b.topicFit ?? 0) - (a.topicFit ?? 0) ||
          (b.authority ?? -1) - (a.authority ?? -1) ||
          a.name.localeCompare(b.name),
      )
  }, [sites, query, type, relevance, mode])

  const visible = rows.slice(0, shown)
  const ids = rows.filter((r) => selected.has(r.id)).map((r) => r.id)
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.id))
  const open = sites.find((s) => s.id === openId) ?? null

  function toggle(id: string, on: boolean) {
    setSelected((s) => {
      const next = new Set(s)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function decide(which: string[], decision: Exclude<WeeklyDecision, "reject">) {
    startTransition(async () => {
      const r = await reviewWeeklySites(which, decision, mode)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      if (r.data.changed === 0) toast.info("Nothing to change there.")
      else toast.success(`${DONE[decision]}: ${siteCount(r.data.changed)}.`)
      setSelected(new Set())
      setOpenId(null)
    })
  }

  function move(id: string) {
    startTransition(async () => {
      const r = await moveLinkKind("weekly", id)
      if (!r.ok) toast.error(r.error)
      else toast.success("Moved to One-time.")
    })
  }

  function actionsFor(s: WeeklySite): RowAction[] {
    if (s.status === "hidden" && s.filterReason === "blocked") return []
    const out: RowAction[] = []
    if (s.status !== "active" && s.status !== "paused")
      out.push({ label: "Approve", icon: Check, run: () => decide([s.id], "approve") })
    if (s.status === "paused") out.push({ label: "Post again", icon: Play, run: () => decide([s.id], "resume") })
    if (s.status !== "rejected" && s.status !== "hidden")
      out.push({ label: "Reject…", icon: X, run: () => setRejecting([s.id]) })
    if (list === "more" && mode !== "manual")
      out.push({ label: "Move to the top list", icon: RotateCcw, run: () => decide([s.id], "promote") })
    // A topic place inside a big site has no One-time side.
    if (s.spaceKey === "" && s.status !== "hidden")
      out.push({ label: "Move to One-time", icon: GitCompareArrows, run: () => move(s.id) })
    return out
  }

  const waiting = list === "review" || list === "more"
  const back = list === "rejected" || list === "hidden"

  return (
    <div className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a site"
            aria-label="Find a site"
            className="h-8 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
          />
        </div>
        <ListFilter
          label="Relevance"
          every="Every relevance"
          value={relevance}
          options={RELEVANCE_FILTERS.filter((r) => sites.some((s) => relevanceBand(s.topicFit)?.label === r)).map((r) => ({
            value: r,
            label: r,
          }))}
          onChange={setRelevance}
        />
        <ListFilter
          label="What to post"
          every="Every kind of post"
          value={type}
          options={types.map((t) => ({ value: t, label: POST_TYPE_LABELS[t] }))}
          onChange={setType}
          className="w-48"
        />
        <p className="ml-auto text-[13px] text-muted-foreground tabular-nums">{siteCount(rows.length)}</p>
      </div>

      {canWork && ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-brand-soft px-3 py-2 text-sm">
          <span className="font-medium tabular-nums">{formatNumber(ids.length)} selected</span>
          {waiting && (
            <Button size="sm" onClick={() => decide(ids, "approve")} disabled={pending}>
              <Check /> Approve
            </Button>
          )}
          {list === "paused" && (
            <Button size="sm" onClick={() => decide(ids, "resume")} disabled={pending}>
              <Play /> Post again
            </Button>
          )}
          {!back && (
            <Button size="sm" variant="outline" onClick={() => setRejecting(ids)} disabled={pending}>
              <X /> Reject…
            </Button>
          )}
          {list === "more" && mode !== "manual" && (
            <Button size="sm" variant="outline" onClick={() => decide(ids, "promote")} disabled={pending}>
              <RotateCcw /> Move to the top list
            </Button>
          )}
          {back && (
            <Button size="sm" variant="outline" onClick={() => decide(ids, "restore")} disabled={pending}>
              <RotateCcw /> Restore
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border bg-card">
        <div
          className={cn(
            "hidden items-center gap-3 bg-muted px-3 py-2 text-xs font-medium text-muted-foreground @3xl:grid",
            posting ? POSTING_COLUMNS : FOUND_COLUMNS,
          )}
        >
          {canWork ? (
            <Checkbox
              checked={allSelected}
              disabled={visible.length === 0}
              onCheckedChange={(v) => visible.forEach((r) => toggle(r.id, v === true))}
              aria-label="Select every site shown"
            />
          ) : (
            <span />
          )}
          <span>Site or topic place</span>
          <span>
            <HeadHelp help={COLUMN_HELP.whatToPost}>What to post</HeadHelp>
          </span>
          <span>
            <HeadHelp help={COLUMN_HELP.relevance}>Relevance</HeadHelp>
          </span>
          {!posting && (
            <span>
              <HeadHelp help={COLUMN_HELP.strength}>Site strength</HeadHelp>
            </span>
          )}
          <span>
            <HeadHelp help={COLUMN_HELP.verdict}>Verdict</HeadHelp>
          </span>
          {posting && (
            <>
              <span>Last posted</span>
              <span>
                <HeadHelp help="The first day a new post there keeps the site's gap between posts.">Next possible</HeadHelp>
              </span>
            </>
          )}
          <span>{posting ? "Login" : list === "hidden" ? "Why hidden" : list === "rejected" ? "Why rejected" : "Why"}</span>
          <span />
        </div>
        <ul className="divide-y">
          {visible.map((s) => (
            <Row
              key={s.id}
              site={s}
              list={list}
              mode={mode}
              posting={posting}
              canWork={canWork}
              selected={selected.has(s.id)}
              active={openId === s.id}
              onSelect={(on) => toggle(s.id, on)}
              onOpen={() => setOpenId(s.id)}
              actions={canWork ? actionsFor(s) : []}
              pending={pending}
            />
          ))}
          {rows.length === 0 && (
            <li className="px-3 py-6 text-sm text-muted-foreground">
              {sites.length === 0 ? EMPTY[list] : "No sites match."}
            </li>
          )}
        </ul>
      </div>
      {rows.length > shown && (
        <Button variant="outline" className="self-start" onClick={() => setShown((n) => n + PAGE)}>
          Show {formatNumber(Math.min(PAGE, rows.length - shown))} more
        </Button>
      )}

      <WeeklySheet
        site={open}
        clientId={clientId}
        mode={mode}
        list={list}
        canWork={canWork}
        pending={pending}
        logins={work?.logins ?? null}
        onDecide={(d) => open && decide([open.id], d)}
        onReject={() => open && setRejecting([open.id])}
        onClose={() => setOpenId(null)}
      />
      <RejectWeeklyDialog
        ids={rejecting}
        mode={mode}
        onClose={() => setRejecting(null)}
        onDone={() => {
          setRejecting(null)
          setSelected(new Set())
          setOpenId(null)
        }}
      />
    </div>
  )
}

function Row({
  site: s,
  list,
  mode,
  posting,
  canWork,
  selected,
  active,
  onSelect,
  onOpen,
  actions,
  pending,
}: {
  site: WeeklySite
  list: WeeklyList
  mode: SearchMode
  posting: { last: Record<string, string>; today: string } | null
  canWork: boolean
  selected: boolean
  active: boolean
  onSelect: (on: boolean) => void
  onOpen: () => void
  actions: RowAction[]
  pending: boolean
}) {
  const verdict = s.verdict ? VERDICT_META[s.verdict] : null
  const last = posting?.last[s.id]
  const next = nextPossible(last, s.minGapDays)
  const others = s.foundIn.filter((f) => f !== mode)
  const why =
    list === "hidden" && s.filterReason
      ? weeklyFilterLabel(s.filterReason)
      : list === "rejected" && s.rejectReason
        ? `${REJECT_LABELS[s.rejectReason]}${s.rejectNote ? `: ${s.rejectNote}` : ""}`
        : (s.why ?? s.notes)
  return (
    <li
      className={cn(
        "relative grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-3 py-2.5 text-sm hover:bg-muted/60",
        posting ? POSTING_COLUMNS : FOUND_COLUMNS,
        (selected || active) && "bg-brand-soft hover:bg-brand-soft",
      )}
    >
      {canWork ? (
        <Checkbox
          className="mt-0.5"
          checked={selected}
          onCheckedChange={(v) => onSelect(v === true)}
          aria-label={`Select ${s.name}`}
        />
      ) : (
        <span />
      )}
      <div className="flex min-w-0 flex-col items-start gap-0.5 pr-8 @3xl:pr-0">
        <button
          type="button"
          onClick={onOpen}
          className="max-w-full truncate text-left font-medium outline-none hover:underline focus-visible:underline"
        >
          {s.name}
        </button>
        <span className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground empty:hidden">
          {s.status === "paused" && list !== "paused" && <StatusTag tone="neutral">Paused</StatusTag>}
          {others.map((f) => (
            <span
              key={f}
              className="rounded-sm bg-muted px-1.5 py-px text-[11px]"
              title={`Also found or added in ${FOUND_IN_LABELS[f]}`}
            >
              {FOUND_IN_LABELS[f]}
            </span>
          ))}
        </span>
        <a
          href={s.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex max-w-full items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          <span className="truncate">{displayUrl(s.url)}</span>
          <ArrowUpRight className="size-3 shrink-0" aria-hidden />
        </a>
      </div>
      <span className="col-start-2 flex flex-wrap gap-1 @3xl:col-start-auto">
        {s.postTypes.length ? (
          s.postTypes.map((t) => (
            <span key={t} className="rounded-sm bg-muted px-1.5 text-xs leading-5 text-muted-foreground">
              {POST_TYPE_LABELS[t]}
            </span>
          ))
        ) : (
          <span className="text-[13px] text-muted-foreground">Not set</span>
        )}
      </span>
      {/* On a narrow page the three marks share one line under the site. */}
      <span className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 @3xl:contents">
        <span>
          <NarrowLabel>Relevance</NarrowLabel>
          <RelevanceTag fit={s.topicFit} />
        </span>
        {!posting && (
          <span>
            <NarrowLabel>Strength</NarrowLabel>
            <Strength place={s} />
          </span>
        )}
        <span>
          <NarrowLabel>Verdict</NarrowLabel>
          {verdict ? (
            <>
              <StatusTag tone={verdict.tone}>{verdict.label}</StatusTag>
              {!s.checkedPage && list === "review" && (
                <span className="ml-1.5 text-xs text-muted-foreground @3xl:ml-0 @3xl:mt-0.5 @3xl:block">
                  Page not checked yet
                </span>
              )}
            </>
          ) : (
            <span className="text-[13px] text-muted-foreground">Not checked</span>
          )}
        </span>
        {posting && (
          <>
            <span className="text-[13px] tabular-nums">
              <NarrowLabel>Last posted</NarrowLabel>
              {last ? formatPlainDay(last) : <span className="text-muted-foreground">Never</span>}
            </span>
            <span className="text-[13px] tabular-nums">
              <NarrowLabel>Next possible</NarrowLabel>
              {next && next > posting.today ? formatPlainDay(next) : <span className="text-success">Now</span>}
            </span>
          </>
        )}
      </span>
      {posting ? (
        <span className="col-start-2 truncate text-[13px] text-muted-foreground @3xl:col-start-auto">
          <NarrowLabel>Login</NarrowLabel>
          {s.login ? s.login.username : "None saved"}
        </span>
      ) : (
        <p className="col-start-2 line-clamp-3 text-[13px] text-muted-foreground @3xl:col-start-auto">{why ?? "—"}</p>
      )}
      <span className="absolute top-1.5 right-2 @3xl:static @3xl:-my-0.5 @3xl:justify-self-end">
        <RowMenu name={s.name} actions={actions} disabled={pending} />
      </span>
    </li>
  )
}

const NarrowLabel = ({ children }: { children: string }) => (
  <span className="mr-1.5 text-xs text-muted-foreground @3xl:sr-only">{children}</span>
)
