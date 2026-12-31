"use client"

import { ArrowUpRight, Search } from "@/components/icons"
import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { displayUrl, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Spam, Strength } from "../../components/bits"
import {
  COLUMN_HELP,
  HeadHelp,
  ListFilter,
  RELEVANCE_FILTERS,
  RelevanceTag,
  RowMenu,
  SortHead,
  type RowAction,
} from "../../components/table-parts"
import { COST_LABELS, REJECT_LABELS, WHAT_TO_DO, WHAT_TO_DO_LABELS, type CostKind, type WhatToDo } from "../../constants"
import { relevanceBand } from "../../links/constants"
import type { AiProspect } from "../queries"
import { CategoryChip, FILTER_LABEL, SharedBadge } from "./ai-ui"

type SortKey = "best" | "name" | "relevance" | "strength"

const PAGE = 50
const ofCount = (p: AiProspect) => p.competitorLinks.find((l) => l.of)?.of ?? null

/** One list of the AI's One-time sites: the same columns and filters as Standard Search (plan 13, 4.6). */
export function AiProspectsTable({
  rows: inTab,
  tab,
  placeLabels,
  canReview,
  selected,
  onSelect,
  onOpen,
  openId,
  actionsFor,
  pending,
}: {
  rows: AiProspect[]
  tab: "review" | "more" | "approved" | "rejected" | "hidden"
  placeLabels: Record<string, string>
  canReview: boolean
  selected: Set<string>
  onSelect: (next: Set<string>) => void
  onOpen: (p: AiProspect) => void
  openId: string | null
  actionsFor: (p: AiProspect) => RowAction[]
  pending: boolean
}) {
  const [query, setQuery] = useState("")
  const [step, setStep] = useState<WhatToDo | "all">("all")
  const [relevance, setRelevance] = useState<(typeof RELEVANCE_FILTERS)[number] | "all">("all")
  const [cost, setCost] = useState<CostKind | "all">("all")
  const [place, setPlace] = useState<string>("all")
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "best", dir: -1 })
  const [shown, setShown] = useState(PAGE)

  const placeIds = useMemo(
    () => Object.keys(placeLabels).filter((id) => inTab.some((p) => p.targetIds.includes(id))),
    [inTab, placeLabels],
  )
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const found = inTab.filter(
      (p) =>
        (step === "all" || p.whatToDo === step) &&
        (relevance === "all" || relevanceBand(p.relevance)?.label === relevance) &&
        (cost === "all" || p.cost === cost) &&
        (place === "all" || p.targetIds.includes(place)) &&
        (!q || [p.name, p.site, p.pageTitle ?? "", p.reason ?? ""].some((t) => t.toLowerCase().includes(q))),
    )
    // The list arrives in its best order (queries.ts).
    if (sort.key === "best") return found
    const value = (p: AiProspect) =>
      sort.key === "name" ? p.name.toLowerCase() : sort.key === "strength" ? p.strength.authority : p.relevance
    return [...found].sort((a, b) => {
      const va = value(a)
      const vb = value(b)
      if (va === vb) return 0
      if (va === null) return 1
      if (vb === null) return -1
      return (va < vb ? -1 : 1) * sort.dir
    })
  }, [inTab, query, step, relevance, cost, place, sort])

  const visible = rows.slice(0, shown)
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.id))
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(selected)
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    onSelect(next)
  }
  const header = (key: SortKey, label: string, help?: string) => (
    <SortHead
      label={label}
      help={help}
      dir={sort.key === key ? sort.dir : null}
      onSort={() =>
        setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "name" ? 1 : -1 }))
      }
    />
  )

  return (
    <div className="flex flex-col gap-3">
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
          options={RELEVANCE_FILTERS.filter((r) => inTab.some((p) => relevanceBand(p.relevance)?.label === r)).map((r) => ({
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
          value={place}
          options={placeIds.map((id) => ({ value: id, label: placeLabels[id] }))}
          onChange={setPlace}
          className="w-52"
        />
        <p className="ml-auto text-[13px] text-muted-foreground tabular-nums">
          {formatNumber(rows.length)} {rows.length === 1 ? "site" : "sites"}
        </p>
      </div>

      <div className="relative overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              {canReview && (
                <th className="w-9 px-3 py-2">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(v) => toggle(visible.map((r) => r.id), v === true)}
                    aria-label="Select every site shown"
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
            {visible.map((p) => (
              <tr
                key={p.id}
                className={cn(
                  "hover:bg-muted/60",
                  (openId === p.id || selected.has(p.id)) && "bg-brand-soft hover:bg-brand-soft",
                )}
              >
                {canReview && (
                  <td className="px-3 py-2 align-top">
                    <Checkbox
                      checked={selected.has(p.id)}
                      onCheckedChange={(v) => toggle([p.id], v === true)}
                      aria-label={`Select ${p.name}`}
                    />
                  </td>
                )}
                <td className="max-w-[300px] px-3 py-2 align-top">
                  <button
                    type="button"
                    onClick={() => onOpen(p)}
                    className="flex flex-col items-start gap-1 text-left outline-none focus-visible:underline"
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {p.name !== p.site && <span>{p.site}</span>}
                      <CategoryChip category={p.category} />
                      <SharedBadge shared={p.sharedCount} of={ofCount(p)} />
                      {!p.sharedCount && p.foundBy.includes("gap_footprint") && (
                        <span title="Found from mentions of competitors, not confirmed links">Features competitors</span>
                      )}
                      {p.alsoInStandard && <span title="Also found by Standard Search">Also in Standard</span>}
                    </span>
                  </button>
                  {p.pageUrl && (
                    <a
                      href={p.pageUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-0.5 inline-flex max-w-full items-center gap-0.5 truncate text-xs text-muted-foreground hover:text-foreground hover:underline"
                    >
                      <span className="truncate">{displayUrl(p.pageUrl)}</span>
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
                  <RelevanceTag fit={p.relevance} />
                </td>
                <td className="px-3 py-2 align-top">
                  <span className="flex flex-col items-start gap-1">
                    <Strength place={p.strength} />
                    {p.strength.spam !== null && p.strength.spam >= 30 && <Spam spam={p.strength.spam} />}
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
                      {FILTER_LABEL[p.filterReason] ?? p.filterReason}
                      {p.reason && <span className="block text-xs">{p.reason}</span>}
                    </>
                  ) : tab === "rejected" && p.rejectReason ? (
                    `${REJECT_LABELS[p.rejectReason]}${p.rejectNote ? `: ${p.rejectNote}` : ""}`
                  ) : (
                    <span className="flex flex-col gap-0.5">
                      <span className="text-foreground">{p.reason ?? p.evidence.find((e) => e.why)?.why ?? "—"}</span>
                      {p.matches && <span className="text-xs">{p.matches}</span>}
                    </span>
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
                <td colSpan={canReview ? 8 : 6} className="px-3 py-6 text-sm text-muted-foreground">
                  {inTab.length === 0 ? EMPTY[tab] : "No sites match."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <Button variant="outline" className="self-start" onClick={() => setShown((n) => n + PAGE)}>
          Show {formatNumber(Math.min(PAGE, rows.length - shown))} more
        </Button>
      )}
    </div>
  )
}

const EMPTY = {
  review: "Nothing waiting for review.",
  more: "Nothing else was kept.",
  approved: "Nothing approved yet.",
  rejected: "Nothing rejected.",
  hidden: "The search hasn't hidden anything.",
}
