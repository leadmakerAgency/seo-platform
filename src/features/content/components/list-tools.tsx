import { ChevronLeft, ChevronRight, Search, X } from "@/components/icons"
import Form from "next/form"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { POST_FILTER_LABEL, POST_FILTERS, type PostFilter } from "../constants"
import type { FilterCounts } from "../queries"

/**
 * Shared pieces of the Posts and Articles lists: status filter with counts, search and paging.
 * Everything lives in the address (search params), so a view can be linked and reloaded.
 */

/** Status filter: All · Drafts · Scheduled · Published · Needs attention, each with its count. */
export function FilterTabs({
  label,
  filter,
  counts,
  hrefFor,
  filters = POST_FILTERS,
}: {
  label: string
  filter: PostFilter
  counts: FilterCounts
  hrefFor: (f: PostFilter) => string
  filters?: readonly PostFilter[]
}) {
  return (
    <nav aria-label={label} className="flex max-w-full overflow-x-auto rounded-lg border bg-card p-0.5">
      {filters.filter((f) => f !== "removed" || counts.removed > 0 || filter === f).map((f) => (
        <Link
          key={f}
          href={hrefFor(f)}
          scroll={false}
          aria-current={filter === f ? "page" : undefined}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm whitespace-nowrap",
            filter === f ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {POST_FILTER_LABEL[f]}
          <span className={cn("text-xs tabular-nums", f === "failed" && counts[f] > 0 ? "text-danger" : "text-muted-foreground")}>
            {formatNumber(counts[f])}
          </span>
        </Link>
      ))}
    </nav>
  )
}

/**
 * A search box that keeps the other filters. Submitting changes only `q` (and goes back to
 * page 1); `keep` carries the tab, status and platform as hidden fields.
 */
export function ListSearch({
  action,
  q,
  keep,
  placeholder,
  clearHref,
}: {
  action: string
  q: string | null
  keep: Record<string, string | null>
  placeholder: string
  clearHref: string
}) {
  return (
    <Form action={action} scroll={false} className="relative w-full sm:w-[260px]">
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input name="q" type="search" defaultValue={q ?? ""} placeholder={placeholder} aria-label={placeholder} maxLength={80} className="h-8 pr-8 pl-8" />
      {q && (
        <Link
          href={clearHref}
          scroll={false}
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </Link>
      )}
    </Form>
  )
}

/** "1–50 of 312" with Previous and Next. Hidden when everything fits on one page. */
export function Pager({
  page,
  pages,
  total,
  pageSize,
  hrefFor,
}: {
  page: number
  pages: number
  total: number
  pageSize: number
  hrefFor: (page: number) => string
}) {
  if (pages <= 1) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span className="tabular-nums">
        {formatNumber(from)}–{formatNumber(to)} of {formatNumber(total)}
      </span>
      <span className="flex items-center gap-1">
        {page > 1 ? (
          <Button asChild variant="outline" size="sm">
            <Link href={hrefFor(page - 1)} scroll={false}>
              <ChevronLeft />
              Previous
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            <ChevronLeft />
            Previous
          </Button>
        )}
        {page < pages ? (
          <Button asChild variant="outline" size="sm">
            <Link href={hrefFor(page + 1)} scroll={false}>
              Next
              <ChevronRight />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Next
            <ChevronRight />
          </Button>
        )}
      </span>
    </nav>
  )
}
