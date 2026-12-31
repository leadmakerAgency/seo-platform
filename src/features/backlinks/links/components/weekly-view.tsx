"use client"

import { ArrowUpRight, Check, Play, RotateCcw, Search, X } from "@/components/icons"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { displayUrl, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Strength } from "../../components/bits"
import { REJECT_LABELS } from "../../constants"
import { reviewWeeklySites, type WeeklyDecision } from "../actions"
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
import type { WeeklySite } from "../queries"
import { RejectWeeklyDialog } from "./weekly-dialogs"
import { WeeklySheet } from "./weekly-sheet"

const PAGE = 50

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
}: {
  clientId: string
  sites: WeeklySite[]
  list: WeeklyList
  mode: SearchMode
  canWork: boolean
}) {
  const [query, setQuery] = useState("")
  const [type, setType] = useState<PostType | "all">("all")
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
          (!q || s.name.toLowerCase().includes(q) || s.site.includes(q)),
      )
      .sort(
        (a, b) =>
          rank(a) - rank(b) ||
          (b.topicFit ?? 0) - (a.topicFit ?? 0) ||
          (b.authority ?? -1) - (a.authority ?? -1) ||
          a.name.localeCompare(b.name),
      )
  }, [sites, query, type, mode])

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
        {types.length > 1 && (
          <Select value={type} onValueChange={(v) => setType(v as PostType | "all")}>
            <SelectTrigger size="sm" className="w-48" aria-label="What to post">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every kind of post</SelectItem>
              {types.map((t) => (
                <SelectItem key={t} value={t}>
                  {POST_TYPE_LABELS[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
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
        <div className="hidden items-center gap-3 bg-muted px-3 py-2 text-xs font-medium text-muted-foreground @3xl:grid @3xl:grid-cols-[1.25rem_minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_7rem_5.5rem_minmax(0,1.3fr)]">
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
          <span>What to post</span>
          <span title="How closely the site's subject fits this client">Relevance</span>
          <span title="DataForSEO Domain Rank, 0–100">Site strength</span>
          <span title="Whether this is a good place to post">Verdict</span>
          <span>{list === "hidden" ? "Why hidden" : list === "rejected" ? "Why rejected" : "Why"}</span>
        </div>
        <ul className="divide-y">
          {visible.map((s) => (
            <Row
              key={s.id}
              site={s}
              list={list}
              mode={mode}
              canWork={canWork}
              selected={selected.has(s.id)}
              active={openId === s.id}
              onSelect={(on) => toggle(s.id, on)}
              onOpen={() => setOpenId(s.id)}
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
  canWork,
  selected,
  active,
  onSelect,
  onOpen,
}: {
  site: WeeklySite
  list: WeeklyList
  mode: SearchMode
  canWork: boolean
  selected: boolean
  active: boolean
  onSelect: (on: boolean) => void
  onOpen: () => void
}) {
  const relevance = relevanceBand(s.topicFit)
  const verdict = s.verdict ? VERDICT_META[s.verdict] : null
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
        "grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-3 py-2.5 text-sm hover:bg-muted/60 @3xl:grid-cols-[1.25rem_minmax(0,1.5fr)_minmax(0,1fr)_5.5rem_7rem_5.5rem_minmax(0,1.3fr)]",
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
      <div className="flex min-w-0 flex-col items-start gap-0.5">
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
          {relevance ? (
            <StatusTag tone={relevance.tone}>{relevance.label}</StatusTag>
          ) : (
            <span className="text-[13px] text-muted-foreground">Not checked</span>
          )}
        </span>
        <span>
          <NarrowLabel>Strength</NarrowLabel>
          <Strength place={s} />
        </span>
        <span>
          <NarrowLabel>Verdict</NarrowLabel>
          {verdict ? (
            <StatusTag tone={verdict.tone}>{verdict.label}</StatusTag>
          ) : (
            <span className="text-[13px] text-muted-foreground">Not checked</span>
          )}
        </span>
      </span>
      <p className="col-start-2 line-clamp-3 text-[13px] text-muted-foreground @3xl:col-start-auto">
        {why ?? "—"}
      </p>
    </li>
  )
}

const NarrowLabel = ({ children }: { children: string }) => (
  <span className="mr-1.5 text-xs text-muted-foreground @3xl:sr-only">{children}</span>
)
