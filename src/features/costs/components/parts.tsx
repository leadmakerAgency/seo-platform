import Link from "next/link"
import type { ReactNode } from "react"

import { ChevronLeft, ChevronRight } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { formatMonth } from "@/lib/dates"
import { cn } from "@/lib/utils"

import { money } from "../labels"

/** The five kinds of cost, in a fixed order with fixed colors (never re-ordered by size). */
export const COST_KINDS = [
  { key: "dfs", label: "DataForSEO", fill: "bg-chart-1" },
  { key: "ai", label: "Claude", fill: "bg-chart-2" },
  { key: "zernio", label: "Zernio", fill: "bg-chart-3" },
  { key: "links", label: "Paid links", fill: "bg-chart-4" },
  { key: "fixed", label: "Fixed bills", fill: "bg-chart-5" },
] as const

export type CostKind = (typeof COST_KINDS)[number]["key"]

/** "‹ December 2026 ›" with links; next is off for the current month. */
export function MonthSwitch({
  month,
  hrefFor,
  prev,
  next,
}: {
  month: string
  hrefFor: (m: string) => string
  prev: string | null
  next: string | null
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center rounded-lg border bg-card">
        <MonthLink href={prev ? hrefFor(prev) : null} label="Previous month">
          <ChevronLeft />
        </MonthLink>
        <MonthLink href={next ? hrefFor(next) : null} label="Next month">
          <ChevronRight />
        </MonthLink>
      </div>
      <span className="text-sm font-medium tabular-nums">{formatMonth(month, true)}</span>
    </div>
  )
}

function MonthLink({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  if (!href)
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={label}>
        {children}
      </Button>
    )
  return (
    <Button asChild variant="ghost" size="icon-sm" aria-label={label}>
      <Link href={href} scroll={false}>
        {children}
      </Link>
    </Button>
  )
}

export type Tile = { key: string; label: string; value: string; note?: ReactNode }

/** A row of figures in one hairline panel (the app's StatStrip look). */
export function Tiles({ items }: { items: Tile[] }) {
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border",
        items.length >= 5 ? "lg:grid-cols-5" : items.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3",
      )}
    >
      {items.map((t) => (
        <div key={t.key} className="flex flex-col gap-1.5 bg-card px-4 pt-3 pb-3.5 last:odd:col-span-2 lg:last:odd:col-span-1">
          <dt className="text-[13px] text-muted-foreground">{t.label}</dt>
          <dd className="font-heading text-[24px] leading-[28px] font-semibold tracking-tight tabular-nums">{t.value}</dd>
          {t.note && <dd className="text-xs text-muted-foreground">{t.note}</dd>}
        </div>
      ))}
    </dl>
  )
}

/** "+$4.20 vs last month" / "−12%"; nothing when there's nothing to compare. */
export function Change({ now, before }: { now: number; before: number }) {
  if (before <= 0 && now <= 0) return null
  if (before <= 0) return <span>New this month</span>
  const diff = now - before
  if (Math.abs(diff) < 0.005) return <span>Same as last month</span>
  return (
    <span className="tabular-nums">
      {diff > 0 ? "+" : "−"}
      {money(Math.abs(diff))} vs last month
    </span>
  )
}

/** One thin stacked bar of the cost kinds; tooltips name each part. */
export function KindBar({ parts, max, label }: { parts: Record<CostKind, number>; max: number; label: string }) {
  const total = COST_KINDS.reduce((s, k) => s + (parts[k.key] ?? 0), 0)
  const summary = COST_KINDS.filter((k) => parts[k.key] > 0)
    .map((k) => `${k.label} ${money(parts[k.key])}`)
    .join(", ")
  return (
    <div
      role="img"
      aria-label={`${label}: ${money(total)}${summary ? ` (${summary})` : ""}`}
      className="flex h-2 w-full gap-0.5 overflow-hidden rounded-[4px] bg-muted"
      style={{ maxWidth: "100%" }}
    >
      {max > 0 &&
        COST_KINDS.filter((k) => parts[k.key] > 0).map((k) => (
          <span
            key={k.key}
            title={`${k.label}: ${money(parts[k.key])}`}
            className={cn("h-full first:rounded-l-[4px] last:rounded-r-[4px]", k.fill)}
            style={{ width: `${(parts[k.key] / max) * 100}%` }}
          />
        ))}
    </div>
  )
}

/** Legend for the cost kinds (always shown with the bars, so color is never the only key). */
export function KindLegend({ kinds = COST_KINDS }: { kinds?: readonly (typeof COST_KINDS)[number][] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {kinds.map((k) => (
        <li key={k.key} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 rounded-[3px]", k.fill)} />
          {k.label}
        </li>
      ))}
    </ul>
  )
}

/** A quiet "nothing here" line inside a panel. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed bg-card px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>
}
