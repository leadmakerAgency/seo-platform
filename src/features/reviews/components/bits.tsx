import type { ReactNode } from "react"

import { Star, TriangleAlert, InfoIcon } from "@/components/icons"
import { cn } from "@/lib/utils"

/** Five stars, filled in ink up to the rating. Read as "4 out of 5 stars". */
export function Stars({ rating, className }: { rating: number | null; className?: string }) {
  if (rating == null) return null
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className={cn("inline-flex items-center gap-0.5", className)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn("size-3.5", n <= rating ? "text-foreground" : "text-border")}
        />
      ))}
    </span>
  )
}

/** A one-line notice above a list: warning (something to fix) or info. */
export function Notice({
  tone = "warning",
  children,
  action,
}: {
  tone?: "warning" | "info"
  children: ReactNode
  action?: ReactNode
}) {
  const Icon = tone === "warning" ? TriangleAlert : InfoIcon
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between",
        tone === "warning" ? "bg-warning-soft text-warning" : "bg-info-soft text-info",
      )}
    >
      <div className="flex gap-2.5">
        <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="text-foreground">{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/** A bordered panel with a list inside (design system: lists and tables). */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-lg border bg-card", className)}>{children}</div>
  )
}

/** The empty state inside a panel. */
export function EmptyPanel({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <Panel className="flex flex-col items-start gap-3 px-5 py-8">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="max-w-[60ch] text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </Panel>
  )
}
