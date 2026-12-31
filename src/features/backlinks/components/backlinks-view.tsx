"use client"

import {
  ArrowDownUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  RotateCcw,
  Search,
  Radar,
  X,
} from "@/components/icons"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { displayUrl, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { reviewPlaces } from "../actions"
import {
  COST_LABELS,
  FILTER_LABELS,
  REJECT_LABELS,
  type CostKind,
  type Tab,
  tabOf,
  TYPE_LABELS,
  WHAT_TO_DO,
  WHAT_TO_DO_LABELS,
  type WhatToDo,
} from "../constants"
import { moveLinkKind } from "../links/actions"
import { relevanceBand } from "../links/constants"
import type { Place } from "../queries"
import { CheckStrengthButton, RejectDialog } from "./backlink-dialogs"
import { Spam, Strength, whyChosen } from "./bits"
import { PlaceSheet } from "./place-sheet"
import {
  COLUMN_HELP,
  HeadHelp,
  ListFilter,
  RELEVANCE_FILTERS,
  RelevanceTag,
  RowMenu,
  type RowAction,
} from "./table-parts"

type SortKey = "best" | "name" | "relevance" | "strength"

const PAGE = 50

/** One tab of the Backlinks page: filters, the table, bulk actions and the place sheet. */
export function BacklinksView({
  places,
  tab,
  clientId,
  target,
  canReview,
  canStrength,
  canForce,
  canLibrary,
  strengthBlocked,
  placeLabels,
  initialPlace,
}: {
  /** Every place of this client; the view picks the tab's rows. */
  places: Place[]
  tab: Tab
  clientId: string
  /** The client's monthly backlinks target (a line after that many rows). */
  target: number
  canReview: boolean
  canStrength: boolean
  canForce: boolean
  canLibrary: boolean
  strengthBlocked: string | null
  /** The client's places (backlink_targets) by id, for "Found for" and the filter. */
  placeLabels: Record<string, string>
  /** ?place=<id> from the URL. */
  initialPlace: string | null
}) {
  const [query, setQuery] = useState("")
  const [step, setStep] = useState<WhatToDo | "all">("all")
  const [relevance, setRelevance] = useState<(typeof RELEVANCE_FILTERS)[number] | "all">("all")
  const [cost, setCost] = useState<CostKind | "all">("all")
  const [placeFilter, setPlaceFilter] = useState<string>(
    initialPlace && placeLabels[initialPlace] ? initialPlace : "all",
  )
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "best", dir: -1 })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)
  const [rejectIds, setRejectIds] = useState<string[] | null>(null)
  const [pending, startTransition] = useTransition()

  const inTab = useMemo(() => places.filter((p) => tabOf(p) === tab), [places, tab])
  const placeIds = useMemo(
    () => Object.keys(placeLabels).filter((id) => inTab.some((p) => p.targetIds.includes(id))),
    [inTab, placeLabels],
  )

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = inTab.filter(
      (p) =>
        (step === "all" || p.whatToDo === step) &&
        (relevance === "all" || relevanceBand(p.aiFit)?.label === relevance) &&
        (cost === "all" || p.cost === cost) &&
        (placeFilter === "all" || p.targetIds.includes(placeFilter)) &&
        (!q ||
          p.name.toLowerCase().includes(q) ||
          p.site.includes(q) ||
          p.hits.some((h) => h.query.includes(q))),
    )
    const value = (p: Place): number | string | null => {
      switch (sort.key) {
        case "name":
          return p.name.toLowerCase()
        case "strength":
          return p.authority
        case "relevance":
          return p.aiFit
        default:
          // The top list keeps its order; elsewhere relevance, then the rule score with strength.
          return p.shortlistRank ? 1000 - p.shortlistRank : (p.aiFit ?? 0) * 100 + p.score
      }
    }
    return [...filtered].sort((a, b) => {
      const va = value(a)
      const vb = value(b)
      if (va === vb) return b.score - a.score || a.name.localeCompare(b.name)
      if (va === null) return 1
      if (vb === null) return -1
      if (typeof va === "string" && typeof vb === "string") return va.localeCompare(vb) * sort.dir
      return ((va as number) - (vb as number)) * sort.dir
    })
  }, [inTab, query, step, relevance, cost, placeFilter, sort])

  const visible = rows.slice(0, shown)
  const selectedIds = [...selected].filter((id) => rows.some((r) => r.id === id))
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.id))
  const open = places.find((p) => p.id === openId) ?? null
  const ranked =
    tab === "review" &&
    sort.key === "best" &&
    step === "all" &&
    relevance === "all" &&
    cost === "all" &&
    placeFilter === "all" &&
    !query.trim()

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function decide(ids: string[], decision: "approve" | "restore" | "promote") {
    startTransition(async () => {
      const r = await reviewPlaces(ids, decision)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(
        `${decision === "approve" ? "Approved" : decision === "promote" ? "Moved to the top list:" : "Moved back:"} ${formatNumber(r.data.changed)} ${r.data.changed === 1 ? "place" : "places"}.`,
      )
      setSelected(new Set())
    })
  }

  function move(id: string) {
    startTransition(async () => {
      const r = await moveLinkKind("onetime", id)
      if (!r.ok) toast.error(r.error)
      else toast.success("Moved to Weekly.")
    })
  }

  function actionsFor(p: Place): RowAction[] {
    if (p.filterReason === "blocked" || p.filterReason === "moved") return []
    const out: RowAction[] = []
    if (p.status !== "approved") out.push({ label: "Approve", icon: Check, run: () => decide([p.id], "approve") })
    if (p.status !== "rejected") out.push({ label: "Reject…", icon: X, run: () => setRejectIds([p.id]) })
    if (tab === "more")
      out.push({ label: "Move to the top list", icon: RotateCcw, run: () => decide([p.id], "promote") })
    if (tab === "approved" || tab === "rejected" || tab === "hidden")
      out.push({ label: "Back to review", icon: RotateCcw, run: () => decide([p.id], "restore") })
    out.push({ label: "Move to Weekly", icon: GitCompareArrows, run: () => move(p.id) })
    return out
  }

  function header(key: SortKey, label: string, help?: string) {
    const active = sort.key === key
    return (
      <th
        className="px-3 py-2 text-left font-medium"
        aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
      >
        <button
          type="button"
          onClick={() =>
            setSort((s) =>
              s.key === key
                ? { key, dir: (s.dir * -1) as 1 | -1 }
                : { key, dir: key === "name" ? 1 : -1 },
            )
          }
          className={cn(
            "inline-flex items-center gap-1 hover:text-foreground",
            active && "text-foreground",
          )}
        >
          {help ? <HeadHelp help={help}>{label}</HeadHelp> : label}
          {active ? (
            sort.dir === 1 ? (
              <ChevronUp className="size-3" aria-hidden />
            ) : (
              <ChevronDown className="size-3" aria-hidden />
            )
          ) : (
            <ArrowDownUp className="size-3 opacity-50" aria-hidden />
          )}
        </button>
      </th>
    )
  }

  const columns = 6 + (canReview ? 2 : 0)

  return (
    <div className="flex flex-col gap-4">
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
            placeholder="Find a site or search"
            aria-label="Find a site or search"
            className="h-8 w-full rounded-lg border border-input bg-card pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
          />
        </div>
        <ListFilter
          label="Relevance"
          every="Every relevance"
          value={relevance}
          options={RELEVANCE_FILTERS.filter((r) => inTab.some((p) => relevanceBand(p.aiFit)?.label === r)).map((r) => ({
            value: r,
            label: r,
          }))}
          onChange={setRelevance}
        />
        <ListFilter
          label="What to do"
          every="Everything to do"
          value={step}
          options={WHAT_TO_DO.filter((w) => inTab.some((p) => p.whatToDo === w)).map((w) => ({
            value: w,
            label: WHAT_TO_DO_LABELS[w],
          }))}
          onChange={setStep}
        />
        <ListFilter
          label="Free or paid"
          every="Free or paid"
          value={cost}
          options={(["free", "paid", "unknown"] as const)
            .filter((c) => inTab.some((p) => p.cost === c))
            .map((c) => ({ value: c, label: COST_LABELS[c] }))}
          onChange={setCost}
          className="w-36"
        />
        <ListFilter
          label="Found for which place"
          every="Every place"
          value={placeFilter}
          options={placeIds.map((id) => ({ value: id, label: placeLabels[id] }))}
          onChange={setPlaceFilter}
          className="w-52"
        />
        <p className="ml-auto text-[13px] text-muted-foreground tabular-nums">
          {formatNumber(rows.length)} {rows.length === 1 ? "place" : "places"}
        </p>
      </div>

      {canReview && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-brand-soft px-3 py-2 text-sm">
          <span className="font-medium tabular-nums">
            {formatNumber(selectedIds.length)} selected
          </span>
          {tab !== "approved" && (
            <Button size="sm" onClick={() => decide(selectedIds, "approve")} disabled={pending}>
              <Check /> Approve
            </Button>
          )}
          {tab !== "rejected" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRejectIds(selectedIds)}
              disabled={pending}
            >
              <X /> Reject…
            </Button>
          )}
          {tab === "more" && (
            <Button size="sm" variant="outline" onClick={() => decide(selectedIds, "promote")} disabled={pending}>
              <RotateCcw /> Move to the top list
            </Button>
          )}
          {(tab === "approved" || tab === "rejected" || tab === "hidden") && (
            <Button size="sm" variant="outline" onClick={() => decide(selectedIds, "restore")} disabled={pending}>
              <RotateCcw /> Back to review
            </Button>
          )}
          {canStrength && (
            <CheckStrengthButton
              clientId={clientId}
              ids={selectedIds}
              disabledReason={strengthBlocked}
              label="Check strength"
              variant="ghost"
              onDone={() => setSelected(new Set())}
            />
          )}
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => setSelected(new Set())}
          >
            Clear
          </Button>
        </div>
      )}

      <div className="relative overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              {canReview && (
                <th className="w-9 px-3 py-2">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(v) =>
                      setSelected((s) => {
                        const next = new Set(s)
                        for (const r of visible) {
                          if (v) next.add(r.id)
                          else next.delete(r.id)
                        }
                        return next
                      })
                    }
                    aria-label="Select every place shown"
                  />
                </th>
              )}
              {header("name", "Site")}
              <th className="px-3 py-2 text-left font-medium">
                <HeadHelp help={COLUMN_HELP.whatToDo}>What to do</HeadHelp>
              </th>
              {header("relevance", "Relevance", COLUMN_HELP.relevance)}
              {header("strength", "Site strength", COLUMN_HELP.strength)}
              <th className="px-3 py-2 text-left font-medium">
                <HeadHelp help={COLUMN_HELP.cost}>Cost</HeadHelp>
              </th>
              <th className="px-3 py-2 text-left font-medium">
                {tab === "hidden" ? "Why hidden" : tab === "rejected" ? "Why rejected" : "Why"}
              </th>
              {canReview && (
                <th className="w-10 px-2 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map((p, i) => (
              <tr
                key={p.id}
                className={cn(
                  "hover:bg-muted/60",
                  (openId === p.id || selected.has(p.id)) && "bg-brand-soft hover:bg-brand-soft",
                  ranked &&
                    i === target - 1 &&
                    rows.length > target &&
                    "border-b-2 border-b-primary/40",
                )}
              >
                {canReview && (
                  <td className="px-3 py-2 align-top">
                    <Checkbox
                      checked={selected.has(p.id)}
                      onCheckedChange={() => toggle(p.id)}
                      aria-label={`Select ${p.name}`}
                    />
                  </td>
                )}
                <td className="max-w-[280px] px-3 py-2 align-top">
                  <button
                    type="button"
                    onClick={() => setOpenId(p.id)}
                    className="flex flex-col items-start gap-0.5 text-left outline-none focus-visible:underline"
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {p.name !== p.site && <span>{p.site}</span>}
                      <span>{TYPE_LABELS[p.type]}</span>
                      {p.source === "ai_visibility" && (
                        <span className="flex items-center gap-1 rounded-sm bg-brand-soft px-1.5 text-brand">
                          <Radar className="size-3" aria-hidden /> Cited by AI
                        </span>
                      )}
                      {p.isCore && (
                        <StatusTag tone="brand" dot={false}>
                          Core listing
                        </StatusTag>
                      )}
                    </span>
                  </button>
                  {p.foundUrl && (
                    <a
                      href={p.foundUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-0.5 inline-flex max-w-full items-center gap-0.5 truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                    >
                      <span className="truncate">{displayUrl(p.foundUrl)}</span>
                      <ArrowUpRight className="size-3 shrink-0" aria-hidden />
                    </a>
                  )}
                </td>
                <td className="px-3 py-2 align-top whitespace-nowrap">
                  {p.whatToDo ? (
                    WHAT_TO_DO_LABELS[p.whatToDo]
                  ) : (
                    <span className="text-[13px] text-muted-foreground">Not sure</span>
                  )}
                </td>
                <td className="px-3 py-2 align-top">
                  {p.isCore && p.aiFit === null ? (
                    <span className="text-[13px] text-muted-foreground">For every client</span>
                  ) : (
                    <RelevanceTag fit={p.aiFit} />
                  )}
                </td>
                <td className="px-3 py-2 align-top">
                  <span className="flex flex-col items-start gap-1">
                    <Strength place={p} />
                    {p.spam !== null && p.spam >= 30 && <Spam spam={p.spam} />}
                  </span>
                </td>
                <td className="px-3 py-2 align-top whitespace-nowrap">
                  <span className={cn(p.cost === "unknown" && "text-[13px] text-muted-foreground")}>
                    {COST_LABELS[p.cost]}
                  </span>
                </td>
                <td className="max-w-[340px] px-3 py-2 align-top text-[13px] text-muted-foreground">
                  {tab === "hidden" && p.filterReason ? (
                    <>
                      {FILTER_LABELS[p.filterReason]}
                      {p.aiReason && <span className="block text-xs">{p.aiReason}</span>}
                    </>
                  ) : tab === "rejected" && p.rejectReason ? (
                    `${REJECT_LABELS[p.rejectReason]}${p.rejectNote ? `: ${p.rejectNote}` : ""}`
                  ) : (
                    <WhyCell place={p} />
                  )}
                </td>
                {canReview && (
                  <td className="px-2 py-1.5 align-top">
                    <RowMenu name={p.name} actions={actionsFor(p)} disabled={pending} />
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns} className="px-3 py-6 text-sm text-muted-foreground">
                  {inTab.length === 0 ? emptyText(tab) : "No places match."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {ranked && rows.length > target && (
        <p className="text-xs text-muted-foreground">
          The line marks this client&apos;s monthly target of {formatNumber(target)} listings.
        </p>
      )}
      {rows.length > shown && (
        <Button variant="outline" className="self-start" onClick={() => setShown((n) => n + PAGE)}>
          Show {formatNumber(Math.min(PAGE, rows.length - shown))} more
        </Button>
      )}
      {tab === "hidden" && rows.length > 0 && (
        <p className="text-xs text-muted-foreground">
          The search hid these. Open one to approve it or send it back to review if the search got
          it wrong.
        </p>
      )}

      <PlaceSheet
        place={open}
        clientId={clientId}
        canReview={canReview}
        canStrength={canStrength}
        canForce={canForce}
        canLibrary={canLibrary}
        strengthBlocked={strengthBlocked}
        placeLabels={placeLabels}
        onOpenChange={(o) => !o && setOpenId(null)}
      />
      {rejectIds && (
        <RejectDialog
          ids={rejectIds}
          open={Boolean(rejectIds)}
          onOpenChange={(o) => !o && setRejectIds(null)}
          onDone={() => setSelected(new Set())}
        />
      )}
    </div>
  )
}

function emptyText(tab: Tab) {
  switch (tab) {
    case "approved":
      return "Nothing approved yet."
    case "rejected":
      return "Nothing rejected."
    case "hidden":
      return "The searches haven't hidden anything."
    default:
      return "Nothing waiting for review."
  }
}

/** Claude's one-line reason when there is one, else how the search found the place. */
function WhyCell({ place }: { place: Place }) {
  if (!place.aiReason) return <span>{whyChosen(place)}</span>
  const matches = place.matches ?? (place.matchedTopic ? `Topic: ${place.matchedTopic}` : null)
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-foreground">{place.aiReason}</span>
      {matches && <span className="text-xs">{matches}</span>}
    </span>
  )
}
