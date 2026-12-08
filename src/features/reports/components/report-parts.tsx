import type { ReactNode } from "react"

import { ArrowDown, ArrowUp } from "@/components/icons"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { BANDS, change, dayLabel, fmt, type Delta, type Figure } from "../figures"
import type { Bands } from "../types"

/**
 * Small building blocks of the report (web view). The PDF has its own versions in pdf/, drawn
 * from the same numbers. No hooks: the client page renders these on the server too.
 */

export { dayLabel, fmt, pct, plural, pos } from "../figures"

/** A change as text with an arrow, so it never relies on colour alone. */
export function DeltaText({ delta }: { delta: Delta | null | undefined }) {
  if (!delta) return null
  if (delta.good === null) return <span className="text-muted-foreground">{delta.text}</span>
  const Icon = delta.up ? ArrowUp : ArrowDown
  return (
    <span className={cn("inline-flex items-center gap-1 tabular-nums", delta.good ? "text-success" : "text-danger")}>
      <Icon aria-hidden className="size-3" />
      {delta.text}
    </span>
  )
}

/** The change against an earlier value (for positions, `better="down"`). */
export function Change(props: Parameters<typeof change>[2] & { now: number | null | undefined; before: number | null | undefined }) {
  const { now, before, ...opts } = props
  return <DeltaText delta={change(now, before, opts)} />
}

/** A row of figures in one hairline panel (the StatStrip look, without links). */
export function Tiles({ items }: { items: Figure[] }) {
  if (!items.length) return null
  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border",
        items.length === 3 ? "@2xl:grid-cols-3" : items.length >= 4 ? "@2xl:grid-cols-4" : "",
      )}
    >
      {items.map((t) => (
        <div key={t.key} className="flex flex-col gap-1.5 bg-card px-4 pt-3 pb-3.5 last:odd:col-span-2 @2xl:last:odd:col-span-1">
          <dt className="text-[13px] text-muted-foreground">{t.label}</dt>
          <dd className="font-heading text-[24px] leading-[28px] font-semibold tracking-tight tabular-nums">{t.value}</dd>
          {(t.delta || t.note) && (
            <dd className="text-xs text-muted-foreground">{t.delta ? <DeltaText delta={t.delta} /> : t.note}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}

/** A small heading inside a section. */
export function Sub({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h4 className="text-sm font-medium">{children}</h4>
      {aside && <span className="text-xs text-muted-foreground">{aside}</span>}
    </div>
  )
}

export type Column<T> = {
  key: string
  label: string
  align?: "left" | "right"
  className?: string
  cell: (row: T) => ReactNode
}

/** A bordered table panel (design system: tables). Numbers right-aligned and tabular. */
export function Table<T>({ columns, rows, rowKey, caption }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T, i: number) => string; caption: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-muted text-xs text-muted-foreground">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn("px-3 py-2 font-medium whitespace-nowrap", c.align === "right" ? "text-right" : "text-left", c.className)}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, i) => (
            <tr key={rowKey(row, i)}>
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn("px-3 py-2 align-top", c.align === "right" ? "text-right tabular-nums whitespace-nowrap" : "text-left", c.className)}
                >
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const BAND_FILL: Record<keyof Bands, string> = {
  top3: "bg-chart-1",
  top10: "bg-chart-1/75",
  top20: "bg-chart-1/50",
  top50: "bg-chart-1/30",
  top100: "bg-chart-1/15",
  notRanked: "bg-muted",
}
const BAND_PARTS = BANDS.map((b) => ({ ...b, fill: BAND_FILL[b.key] }))

/** Keywords per position band as one stacked bar (one hue, darker = better). */
export function BandBar({ label, bands, total }: { label: string; bands: Bands; total: number }) {
  const parts = BAND_PARTS.filter((p) => bands[p.key] > 0)
  const summary = parts.map((p) => `${p.label}: ${bands[p.key]}`).join(", ")
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">
          {fmt(bands.top3 + bands.top10)} in the top 10
        </span>
      </div>
      <div role="img" aria-label={`${label}. ${summary}`} className="flex h-3 w-full gap-0.5 overflow-hidden rounded-[4px]">
        {total > 0 &&
          parts.map((p) => (
            <span
              key={p.key}
              title={`${p.label}: ${bands[p.key]}`}
              className={cn("h-full", p.fill)}
              style={{ width: `${(100 * bands[p.key]) / total}%` }}
            />
          ))}
      </div>
    </div>
  )
}

export function BandLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {BAND_PARTS.map((p) => (
        <li key={p.key} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 rounded-[2px]", p.fill)} />
          {p.label}
        </li>
      ))}
    </ul>
  )
}

/** Weekly totals as simple columns, with the value on hover and in the label for readers. */
export function WeekBars({ label, rows }: { label: string; rows: { week: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  const peak = rows.reduce((a, r, i) => (r.value > rows[a].value ? i : a), 0)
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-[13px] text-muted-foreground">{label}</figcaption>
      <div role="img" aria-label={`${label}: ${rows.map((r) => `week of ${weekLabel(r.week)} ${r.value}`).join(", ")}`} className="flex h-28 items-end gap-2 border-b">
        {rows.map((r, i) => (
          <div key={r.week} className="flex h-full flex-1 flex-col justify-end gap-1" title={`Week of ${weekLabel(r.week)}: ${formatNumber(r.value)}`}>
            {i === peak && r.value > 0 && <span className="text-center text-xs tabular-nums">{formatNumber(r.value)}</span>}
            <span className="w-full rounded-t-[4px] bg-chart-1" style={{ height: `${Math.max(r.value > 0 ? 3 : 0, (100 * r.value) / max)}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-2 text-[11px] text-muted-foreground">
        {rows.map((r) => (
          <span key={r.week} className="flex-1 text-center tabular-nums">
            {weekLabel(r.week)}
          </span>
        ))}
      </div>
    </figure>
  )
}

const weekLabel = dayLabel

/** A plain bulleted list of short sentences. */
export function Points({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  )
}
