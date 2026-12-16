"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Bot, ChevronLeft, ChevronRight, Download, Loader2, Search } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { csvFileName } from "@/lib/csv"
import { downloadText } from "@/lib/download"
import { formatNumber, formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { OnPageFilter, OnPageRow } from "../../on-page"
import { exportWpPagesCsv } from "../../on-page-actions"
import { CountChip, descriptionLimits, IssueTags, titleLimits } from "./bits"
import { BulkSuggest } from "./bulk-suggest"
import { EditSheet, type SheetSite } from "./edit-sheet"

const MAX_BULK = 20

const selectClass =
  "h-8 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"

export function PagesTable({
  site,
  rows,
  total,
  filter,
  pageSize,
  basePath,
  siteParam,
  csvName,
  keywords,
  found = {},
  canEdit,
  editBlocked,
}: {
  site: SheetSite
  rows: OnPageRow[]
  total: number
  filter: OnPageFilter
  pageSize: number
  basePath: string
  siteParam: string | null
  csvName: string
  keywords: string[]
  /** Tracked keywords found on each page, by WordPress id (features/keyword-placement). */
  found?: Record<number, string[]>
  canEdit: boolean
  editBlocked: string | null
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [q, setQ] = useState(filter.q ?? "")
  const [openId, setOpenId] = useState<number | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkKey, setBulkKey] = useState(0)
  const [exporting, startExport] = useTransition()

  const open = rows.find((r) => r.wpId === openId) ?? null
  const canBulk = canEdit && !editBlocked
  const pages = Math.max(1, Math.ceil(total / pageSize))

  const go = (over: Record<string, string | null>) => {
    const p = new URLSearchParams()
    const cur: Record<string, string | null> = {
      site: siteParam,
      issue: filter.issue,
      type: filter.type,
      q: filter.q,
      sort: filter.sort === "issues" ? null : filter.sort,
      page: filter.page > 1 ? String(filter.page) : null,
      ...over,
    }
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v)
    const s = p.toString()
    return `${basePath || pathname}${s ? `?${s}` : ""}`
  }

  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else if (n.size < MAX_BULK) n.add(id)
      else toast.info(`At most ${MAX_BULK} pages at a time.`)
      return n
    })
  const allOnPage = rows.slice(0, MAX_BULK).map((r) => r.wpId)
  const allSelected = allOnPage.length > 0 && allOnPage.every((id) => selected.has(id))

  const exportCsv = () =>
    startExport(async () => {
      const r = await exportWpPagesCsv(site.id, {
        issue: filter.issue,
        type: filter.type,
        q: filter.q,
      })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      downloadText(
        csvFileName(csvName, filter.issue ? `pages-${filter.issue}` : "pages"),
        r.data.csv,
      )
      toast.success(
        `Downloaded ${formatNumber(r.data.count)} ${r.data.count === 1 ? "page" : "pages"}`,
      )
    })

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <form
          role="search"
          className="relative w-full sm:w-64"
          onSubmit={(e) => {
            e.preventDefault()
            router.push(go({ q: q.trim() || null, page: null }), { scroll: false })
          }}
        >
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            aria-label="Search pages by title or address"
            placeholder="Search title or address"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-8 pl-8"
          />
        </form>
        <select
          aria-label="Type"
          className={selectClass}
          value={filter.type ?? ""}
          onChange={(e) =>
            router.push(go({ type: e.target.value || null, page: null }), { scroll: false })
          }
        >
          <option value="">Pages and posts</option>
          <option value="page">Pages</option>
          <option value="post">Posts</option>
        </select>
        <select
          aria-label="Sort"
          className={selectClass}
          value={filter.sort}
          onChange={(e) =>
            router.push(
              go({ sort: e.target.value === "issues" ? null : e.target.value, page: null }),
              { scroll: false },
            )
          }
        >
          <option value="issues">Most to fix first</option>
          <option value="modified">Recently changed</option>
          <option value="title">Title A–Z</option>
        </select>
        <div className="ml-auto flex items-center gap-2">
          {canBulk && selected.size > 0 && (
            <Button
              size="sm"
              onClick={() => {
                setBulkKey((k) => k + 1)
                setBulkOpen(true)
              }}
            >
              <Bot aria-hidden />
              Suggest with AI for {selected.size}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={exporting || total === 0}
            onClick={exportCsv}
          >
            {exporting ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Download aria-hidden />
            )}
            <span className="hidden sm:inline">Download CSV</span>
            <span className="sm:hidden">CSV</span>
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          No pages match.{" "}
          <Link href={basePath} className="font-medium text-brand hover:underline">
            Show all pages
          </Link>
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs font-medium text-muted-foreground">
              <tr>
                {canBulk && (
                  <th className="w-9 px-3 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Select the first ${allOnPage.length} pages`}
                      className="size-4 accent-[var(--primary)]"
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(allOnPage))}
                    />
                  </th>
                )}
                <th className="px-3 py-2 @3xl:w-[32%]">Page</th>
                <th className="hidden px-3 py-2 @3xl:table-cell @3xl:w-[26%]">SEO title</th>
                <th className="hidden px-3 py-2 @5xl:table-cell @5xl:w-[28%]">Meta description</th>
                <th className="hidden px-3 py-2 @2xl:table-cell">Issues</th>
                <th className="hidden w-28 px-3 py-2 text-right @4xl:table-cell">Changed</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr
                  key={r.wpId}
                  className={cn(
                    "cursor-pointer align-top hover:bg-muted/60",
                    selected.has(r.wpId) && "bg-brand-soft hover:bg-brand-soft",
                  )}
                  onClick={() => setOpenId(r.wpId)}
                >
                  {canBulk && (
                    <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.title || `page ${r.wpId}`}`}
                        className="size-4 accent-[var(--primary)]"
                        checked={selected.has(r.wpId)}
                        onChange={() => toggle(r.wpId)}
                      />
                    </td>
                  )}
                  <td className="max-w-0 px-3 py-2.5">
                    <button
                      type="button"
                      className="block max-w-full truncate text-left font-medium hover:underline"
                      onClick={(e) => {
                        e.stopPropagation()
                        setOpenId(r.wpId)
                      }}
                    >
                      {r.title || "(no title)"}
                    </button>
                    <span className="block truncate text-xs text-muted-foreground">
                      {r.type === "post" ? "Post" : r.type === "page" ? "Page" : r.type}
                      {r.status !== "publish" ? ` · ${r.status}` : ""}
                      {r.noindex ? " · noindex" : ""}
                      {r.url ? ` · ${r.url.replace(/^https?:\/\/[^/]+/, "") || "/"}` : ""}
                    </span>
                    {found[r.wpId]?.length > 0 && (
                      <span className="block truncate text-xs text-muted-foreground" title={`Tracked keywords on this page: ${found[r.wpId].join(", ")}`}>
                        Keywords: {found[r.wpId].slice(0, 3).join(", ")}
                        {found[r.wpId].length > 3 ? ` +${found[r.wpId].length - 3}` : ""}
                      </span>
                    )}
                    <span className="mt-1 block @2xl:hidden">
                      <IssueTags issues={r.issues} max={2} />
                    </span>
                  </td>
                  <td className="hidden max-w-0 px-3 py-2.5 @3xl:table-cell">
                    <span
                      className={cn(
                        "block truncate",
                        !r.seoTitle && "text-muted-foreground italic",
                      )}
                    >
                      {r.seoTitle || "Default"}
                    </span>
                    {r.seoTitle && !r.seoTemplate && (
                      <CountChip value={r.seoTitle} {...titleLimits} />
                    )}
                  </td>
                  <td className="hidden max-w-0 px-3 py-2.5 @5xl:table-cell">
                    <span
                      className={cn(
                        "line-clamp-2",
                        !r.seoDescription && "text-muted-foreground italic",
                      )}
                    >
                      {r.seoDescription || "None"}
                    </span>
                    {r.seoDescription && !r.seoTemplate && (
                      <CountChip value={r.seoDescription} {...descriptionLimits} />
                    )}
                  </td>
                  <td className="hidden px-3 py-2.5 @2xl:table-cell">
                    <IssueTags issues={r.issues} />
                  </td>
                  <td className="hidden px-3 py-2.5 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums @4xl:table-cell">
                    {r.modifiedAt ? formatRelative(r.modifiedAt) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav
          aria-label="Pages of results"
          className="flex items-center justify-between gap-2 text-sm text-muted-foreground"
        >
          <span className="tabular-nums">
            {formatNumber((filter.page - 1) * pageSize + 1)}–
            {formatNumber(Math.min(filter.page * pageSize, total))} of {formatNumber(total)}
          </span>
          <span className="flex gap-1">
            <Button
              asChild={filter.page > 1}
              variant="outline"
              size="sm"
              disabled={filter.page <= 1}
            >
              {filter.page > 1 ? (
                <Link
                  href={go({ page: filter.page - 1 > 1 ? String(filter.page - 1) : null })}
                  scroll={false}
                >
                  <ChevronLeft aria-hidden />
                  Previous
                </Link>
              ) : (
                <span>
                  <ChevronLeft aria-hidden />
                  Previous
                </span>
              )}
            </Button>
            <Button
              asChild={filter.page < pages}
              variant="outline"
              size="sm"
              disabled={filter.page >= pages}
            >
              {filter.page < pages ? (
                <Link href={go({ page: String(filter.page + 1) })} scroll={false}>
                  Next
                  <ChevronRight aria-hidden />
                </Link>
              ) : (
                <span>
                  Next
                  <ChevronRight aria-hidden />
                </span>
              )}
            </Button>
          </span>
        </nav>
      )}

      <EditSheet
        key={open?.wpId ?? "closed"}
        page={open}
        site={site}
        keywords={open ? [...new Set([...(found[open.wpId] ?? []).filter((k) => keywords.includes(k)), ...keywords])] : keywords}
        canEdit={canEdit}
        editBlocked={editBlocked}
        onOpenChange={(o) => !o && setOpenId(null)}
      />
      {bulkOpen && (
        <BulkSuggest
          key={bulkKey}
          open={bulkOpen}
          onOpenChange={setBulkOpen}
          connectionId={site.id}
          wpIds={[...selected]}
          canTitle={site.supports === null || site.supports.includes("title")}
          onDone={() => setSelected(new Set())}
        />
      )}
    </section>
  )
}
