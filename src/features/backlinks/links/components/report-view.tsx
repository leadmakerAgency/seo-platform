"use client"

import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Globe, Pencil, Plus, RefreshCw, Search, Target, Trash2, Undo2, Unlink, Upload } from "@/components/icons"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { downloadText } from "@/lib/download"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { BacklinksHeader } from "../../components/backlinks-header"
import { RowMenu, type RowAction } from "../../components/table-parts"
import { formatPlainDay } from "../../manual/components/bits"
import { checkReportLinks, confirmReportLink, deleteWeeklyPost, markReportLink, setLinkTopic, undoLinkImport } from "../actions"
import { checkView } from "../check-view"
import type { LinkImport } from "../queries"
import { CHECKS_PER_CALL } from "../schemas"
import {
  bySheet,
  CLIENT_SHEETS,
  excelSheets,
  linkHeader,
  MADE_BY_LABELS,
  relevanceText,
  reportCsv,
  reportFileName,
  SHEET_KEYS,
  SHEET_LABELS,
  sheetTitle,
  VIEWS,
  type Period,
  type ReportLink,
  type ReportView as View,
  type SheetKey,
} from "../sheet"
import { AddLinksDialog } from "./add-links-dialog"
import { CheckState, type CheckActions } from "./check-state"
import { EditLinkDialog } from "./edit-link-dialog"
import { LinkQuality } from "./link-quality"

const VIEW_LABELS: Record<View, string> = { week: "Week", month: "Month", all: "All time" }
const VIEW_QUERY: Record<View, string> = { week: "", month: "&view=month", all: "&view=all" }
/** Rows of one section drawn at once; "All time" can hold thousands. */
const STEP = 200
/** Links "Check links" opens in one go; longer lists are checked by the job on their own. */
const CHECK_MAX = 100

type Asking =
  | { what: "delete"; link: ReportLink }
  | { what: "gone"; link: ReportLink }
  | { what: "undo"; list: LinkImport }

/** The sheet: one section per type, each with its title bar and numbered links. */
export function ReportView({
  client,
  base,
  href,
  period,
  today,
  links,
  capped,
  imports,
  site,
  ownHost,
  canWork,
  canUndo,
  weeklyReport,
  chrome,
}: {
  client: { id: string; name: string }
  base: string
  /** The report's own address; the period is added to it. */
  href: string
  period: Period
  today: string
  links: ReportLink[]
  capped: boolean
  imports: LinkImport[]
  /** The client's website, for the title bars and file names. */
  site: string
  ownHost: string | null
  canWork: boolean
  canUndo: boolean
  /** Who may open the client's weekly report. */
  weeklyReport: boolean
  chrome: ReactNode
}) {
  const router = useRouter()
  const [type, setType] = useState<SheetKey | "all">("all")
  const [q, setQ] = useState("")
  const [more, setMore] = useState(false)
  const [adding, setAdding] = useState<"paste" | "file" | null>(null)
  const [editing, setEditing] = useState<ReportLink | null>(null)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [needsLook, setNeedsLook] = useState(false)
  const [checking, setChecking] = useState<{ done: number; of: number } | null>(null)
  const [pending, startTransition] = useTransition()

  const live = links.filter((l) => !l.gone)
  const count = (t: SheetKey) => live.filter((l) => l.sheet === t).length
  const types = SHEET_KEYS.filter((t) => CLIENT_SHEETS.includes(t) || t === type || links.some((l) => l.sheet === t))
  const needle = q.trim().toLowerCase()
  const toLookAt = live.filter((l) => checkView(l).needsLook).length
  const onlyLook = needsLook && toLookAt > 0
  const shown = links.filter(
    (l) =>
      (!onlyLook || checkView(l).needsLook) &&
      (type === "all" || l.sheet === type) &&
      (!needle || l.siteName.toLowerCase().includes(needle) || l.url.toLowerCase().includes(needle)),
  )
  const sections = bySheet(shown)
  const checkable = shown.filter((l) => !l.gone)
  const counted = links.filter((l) => l.counted).length
  const vendor = live.filter((l) => l.madeBy === "vendor").length

  // Links that were just saved are checked in the background; show the answers as they come in.
  const waiting = live.some((l) => !l.checkedAt)
  useEffect(() => {
    if (!waiting) return
    let left = 8
    const timer = window.setInterval(() => {
      if (left-- <= 0) window.clearInterval(timer)
      else if (document.visibilityState === "visible") router.refresh()
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [waiting, router])

  function act(run: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    startTransition(async () => {
      const r = await run()
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(done)
      setAsking(null)
    })
  }

  function judge(l: ReportLink, onTopic: boolean) {
    startTransition(async () => {
      const r = await setLinkTopic(l.id, onTopic)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      const n = r.data.links
      toast.success(`Saved as ${onTopic ? "on topic" : "a general site"}${n > 1 ? ` for ${formatNumber(n)} links on this website` : ""}.`)
    })
  }

  /** A few links per call, so each one finishes in time and the count moves. */
  async function checkNow(list: ReportLink[]) {
    setChecking({ done: 0, of: list.length })
    let checked = 0
    try {
      for (let at = 0; at < list.length; at += CHECKS_PER_CALL) {
        const group = list.slice(at, at + CHECKS_PER_CALL).map((l) => ({ source: l.source, id: l.id }))
        const r = await checkReportLinks(client.id, group)
        if (!r.ok) {
          toast.error(r.error)
          break
        }
        checked += r.data.checked
        setChecking({ done: at + group.length, of: list.length })
      }
      if (checked) toast.success(`Checked ${formatNumber(checked)} ${checked === 1 ? "link" : "links"}.`)
    } catch {
      toast.error("The check stopped. Try again.")
    } finally {
      setChecking(null)
      router.refresh()
    }
  }

  const checkActions: CheckActions = {
    onCheck: (l) => void checkNow([l]),
    onSeen: (l) => act(() => confirmReportLink(l.source, l.id), "Saved. The link is there."),
    onGone: (l) => setAsking({ what: "gone", link: l }),
  }

  async function exportFile(kind: "xlsx" | "csv") {
    const name = reportFileName(site, period, today)
    if (kind === "csv") {
      downloadText(`${name}.csv`, reportCsv(links))
      return
    }
    try {
      const { writeXlsx } = await import("../xlsx")
      const bytes = writeXlsx(excelSheets(links, site, more))
      downloadText(
        `${name}.xlsx`,
        bytes as Uint8Array<ArrayBuffer>,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      )
    } catch {
      toast.error("The Excel file couldn't be made. Reload the page and try again.")
    }
  }

  function actionsFor(l: ReportLink): RowAction[] {
    if (!canWork) return []
    if (l.source === "listing")
      return [
        {
          label: "Open in Manual Search",
          icon: ExternalLink,
          run: () => router.push(`${base}?mode=manual&stage=live&sheet=${l.id}`),
        },
        { label: "Check now", icon: RefreshCw, run: () => void checkNow([l]) },
        { label: "The link is gone", icon: Unlink, run: () => setAsking({ what: "gone", link: l }) },
      ]
    return [
      { label: "Edit", icon: Pencil, run: () => setEditing(l) },
      ...(l.gone ? [] : [{ label: "Check now", icon: RefreshCw, run: () => void checkNow([l]) }]),
      // The client's own weekly sites have their relevance already.
      ...(l.ownSite || l.onTopic === true ? [] : [{ label: "The site is on topic", icon: Target, run: () => judge(l, true) }]),
      ...(l.ownSite || l.onTopic === false ? [] : [{ label: "It's a general site", icon: Globe, run: () => judge(l, false) }]),
      l.gone
        ? {
            label: "It's live again",
            icon: Undo2,
            run: () => act(() => markReportLink(client.id, "post", l.id, false), "Marked as live."),
          }
        : { label: "The link is gone", icon: Unlink, run: () => setAsking({ what: "gone", link: l }) },
      { label: "Delete", icon: Trash2, run: () => setAsking({ what: "delete", link: l }) },
    ]
  }

  return (
    <>
      <BacklinksHeader
        clientName={client.name}
        description="Every live link in one sheet, from One-time, Weekly and the lists you add"
        actions={
          <>
            {weeklyReport && (
              <Button asChild variant="outline">
                <Link href={`${base}/weekly-report${period.view === "week" ? `?week=${period.from}` : ""}`}>
                  <FileText /> Weekly report
                </Link>
              </Button>
            )}
            {links.some((l) => !l.gone) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">
                    <Download /> Export
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-auto min-w-52">
                  <DropdownMenuItem onSelect={() => void exportFile("xlsx")}>Excel, one tab per type</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void exportFile("csv")}>CSV, everything in one list</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {canWork && (
              <>
                <Button variant="outline" onClick={() => setAdding("file")}>
                  <Upload /> Import
                </Button>
                <Button onClick={() => setAdding("paste")}>
                  <Plus /> Add links
                </Button>
              </>
            )}
          </>
        }
      />
      {chrome}

      <section className="@container flex flex-col gap-4" aria-label="Link report">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex items-center gap-1">
            {period.prev !== null && (
              <Button asChild size="icon-sm" variant="ghost">
                <Link href={href + period.prev} scroll={false} aria-label={`The ${period.view} before`}>
                  <ChevronLeft />
                </Link>
              </Button>
            )}
            <h2 className="font-heading text-base font-semibold tabular-nums">{period.label}</h2>
            {period.next !== null && (
              <Button asChild size="icon-sm" variant="ghost">
                <Link href={href + period.next} scroll={false} aria-label={`The ${period.view} after`}>
                  <ChevronRight />
                </Link>
              </Button>
            )}
            {!period.current && (
              <Button asChild size="sm" variant="ghost">
                <Link href={href + VIEW_QUERY[period.view]} scroll={false}>
                  This {period.view}
                </Link>
              </Button>
            )}
          </div>
          {links.length > 0 && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatNumber(live.length)} live {live.length === 1 ? "link" : "links"} · {formatNumber(counted)} counted as
              delivered
              {vendor > 0 && ` · ${formatNumber(vendor)} by the outside company`}
            </p>
          )}
          <nav aria-label="Period" className="ml-auto flex rounded-lg border bg-card p-0.5">
            {VIEWS.map((v) => (
              <Link
                key={v}
                href={href + VIEW_QUERY[v]}
                scroll={false}
                aria-current={v === period.view ? "true" : undefined}
                className={cn(
                  "inline-flex h-7 items-center rounded-md px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/35",
                  v === period.view ? "bg-brand-soft font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {VIEW_LABELS[v]}
              </Link>
            ))}
          </nav>
        </div>

        <LinkQuality links={links} today={today} />

        <div role="group" aria-label="Type of link" className="flex flex-wrap gap-x-5 border-b">
          {(["all", ...types] as const).map((t) => {
            const n = t === "all" ? live.length : count(t)
            return (
              <button
                key={t}
                type="button"
                aria-pressed={t === type}
                onClick={() => setType(t)}
                className={cn(
                  "-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/35",
                  t === type
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t === "all" ? "All types" : SHEET_LABELS[t]}
                <span className="text-xs text-muted-foreground tabular-nums">{formatNumber(n)}</span>
              </button>
            )
          })}
        </div>

        {links.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="relative w-full @lg:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by site"
                aria-label="Search by site"
                className="h-8 pl-8"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={more} onCheckedChange={(v) => setMore(v === true)} />
              More columns
            </label>
            {toLookAt > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={onlyLook} onCheckedChange={(v) => setNeedsLook(v === true)} />
                Only links to look at
                <span className="text-xs text-muted-foreground tabular-nums">{formatNumber(toLookAt)}</span>
              </label>
            )}
            {canWork && checkable.length > 0 && checkable.length <= CHECK_MAX && (
              <Button
                size="sm"
                variant="outline"
                className="ml-auto"
                disabled={checking !== null || pending}
                onClick={() => void checkNow(checkable)}
              >
                <RefreshCw className={cn(checking && "animate-spin")} />
                {checking
                  ? `Checking ${formatNumber(checking.done)} of ${formatNumber(checking.of)}`
                  : `Check ${formatNumber(checkable.length)} ${checkable.length === 1 ? "link" : "links"} now`}
              </Button>
            )}
            {capped && (
              <p className="text-[13px] text-warning">Only the first {formatNumber(links.length)} links are shown. Pick a month to see the rest.</p>
            )}
          </div>
        )}

        {links.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-5 text-sm">
            <div className="flex flex-col gap-1">
              <p className="font-medium">
                {period.view === "all" ? "No live links yet" : `No live links ${period.current ? "this" : "in that"} ${period.view}`}
              </p>
              <p className="max-w-[68ch] text-muted-foreground">
                When a link goes live under One-time or Weekly, it shows up here by itself. Add links for work done
                outside the app, or import an old sheet.
              </p>
            </div>
            {canWork && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setAdding("paste")}>
                  <Plus /> Add links
                </Button>
                <Button variant="outline" onClick={() => setAdding("file")}>
                  <Upload /> Import a file
                </Button>
              </div>
            )}
          </div>
        ) : sections.length === 0 ? (
          <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
            {needle
              ? `No link matches “${q.trim()}” here.`
              : onlyLook
                ? "Nothing to look at for this type."
                : `No ${SHEET_LABELS[type as SheetKey]} links in this period.`}
          </p>
        ) : (
          sections.map((s) => (
            <Section
              // A new period or search starts from the top again.
              key={`${s.sheet}-${period.from}-${needle}`}
              sheet={s.sheet}
              rows={s.rows}
              title={sheetTitle(s.sheet, site)}
              more={more}
              menu={canWork ? actionsFor : null}
              check={canWork ? checkActions : null}
              disabled={pending || checking !== null}
            />
          ))
        )}

        {imports.length > 0 && (
          <Imports imports={imports} onUndo={canUndo ? (list) => setAsking({ what: "undo", list }) : null} />
        )}
      </section>

      {adding && (
        <AddLinksDialog
          clientId={client.id}
          from={adding}
          ownHost={ownHost}
          today={today}
          period={period}
          href={href}
          onClose={() => setAdding(null)}
        />
      )}
      {editing && <EditLinkDialog clientId={client.id} link={editing} today={today} onClose={() => setEditing(null)} />}

      <AlertDialog open={asking !== null} onOpenChange={(o) => !o && !pending && setAsking(null)}>
        <AlertDialogContent>
          {asking && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {asking.what === "delete"
                    ? "Delete this link?"
                    : asking.what === "gone"
                      ? "Is this link gone?"
                      : `Take back ${formatNumber(asking.list.added)} ${asking.list.added === 1 ? "link" : "links"}?`}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {asking.what === "delete"
                    ? `The link on ${asking.link.siteName} leaves the report and the month's count. This can't be undone.`
                    : asking.what === "gone"
                      ? asking.link.source === "listing"
                        ? `${asking.link.siteName} goes back to Manual Search as work to do, and no longer counts.`
                        : `The link on ${asking.link.siteName} stays in the sheet marked as gone, and no longer counts.`
                      : "Every link from this list leaves the report and the month's count, also the ones edited since. This can't be undone, but the list can be added again."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant={asking.what === "gone" ? "default" : "destructive"}
                  disabled={pending}
                  onClick={(e) => {
                    // Stays open until it's saved, so an error isn't lost.
                    e.preventDefault()
                    if (asking.what === "undo") act(() => undoLinkImport(asking.list.id), "The list was taken back.")
                    else if (asking.what === "delete") act(() => deleteWeeklyPost(asking.link.id), "Deleted.")
                    else
                      act(() => markReportLink(client.id, asking.link.source, asking.link.id, true), "Marked as gone.")
                  }}
                >
                  {pending ? "Saving…" : asking.what === "delete" ? "Delete link" : asking.what === "gone" ? "Mark as gone" : "Take back"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Section({
  sheet,
  rows,
  title,
  more,
  menu,
  check,
  disabled,
}: {
  sheet: SheetKey
  rows: ReportLink[]
  title: string
  more: boolean
  menu: ((l: ReportLink) => RowAction[]) | null
  check: CheckActions | null
  disabled: boolean
}) {
  const [limit, setLimit] = useState(STEP)
  const th = "px-3 py-2 text-left font-medium"
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <h3 className="bg-tab-active px-4 py-2 text-center text-sm font-semibold text-tab-active-foreground">{title}</h3>
      <div className="overflow-x-auto">
        <table className={cn("w-full table-fixed text-sm", more && "min-w-[1080px]")}>
          <thead className="border-b bg-muted text-xs text-muted-foreground">
            <tr>
              <th className={cn(th, "w-14")}>S.No</th>
              <th className={cn(th, "hidden w-[24%] @2xl:table-cell", more && "table-cell w-36 @2xl:w-36")}>Website</th>
              <th className={th}>{linkHeader(sheet)}</th>
              {more && (
                <>
                  <th className={cn(th, "w-44")}>Page linked to</th>
                  <th className={cn(th, "w-28")}>Date</th>
                  <th className={cn(th, "w-32")}>Who</th>
                  <th className={cn(th, "w-28")}>Relevance</th>
                </>
              )}
              <th className={cn(th, "hidden w-44 @2xl:table-cell", more && "table-cell")}>Check</th>
              {menu && (
                <th className="w-12">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.slice(0, limit).map((l, i) => (
              <tr key={l.id} className="align-top hover:bg-muted/60">
                <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{l.gone ? "" : i + 1}</td>
                <td className={cn("hidden truncate px-3 py-2.5 @2xl:table-cell", more && "table-cell")} title={l.siteName}>
                  {l.siteName}
                </td>
                <td className="px-3 py-2.5">
                  <span className={cn("block truncate font-medium @2xl:hidden", more && "hidden")}>{l.siteName}</span>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    title={l.url}
                    className={cn("block truncate text-brand hover:underline", l.gone && "text-muted-foreground line-through")}
                  >
                    {l.url}
                  </a>
                  <span className={cn("mt-1 block @2xl:hidden", more && "hidden")}>
                    <CheckState link={l} actions={check} disabled={disabled} />
                  </span>
                </td>
                {more && (
                  <>
                    <td className="truncate px-3 py-2.5 text-[13px]" title={l.targetUrl ?? undefined}>
                      {l.targetUrl?.replace(/^https?:\/\/(www\.)?/, "")}
                    </td>
                    <td className="px-3 py-2.5 text-[13px] whitespace-nowrap">{formatPlainDay(l.liveOn)}</td>
                    <td className="truncate px-3 py-2.5 text-[13px]">
                      {l.madeBy === "vendor" ? MADE_BY_LABELS.vendor : l.who}
                    </td>
                    <td className="px-3 py-2.5 text-[13px]">{relevanceText(l.onTopic)}</td>
                  </>
                )}
                <td className={cn("hidden px-3 py-2.5 @2xl:table-cell", more && "table-cell")}>
                  <CheckState link={l} actions={check} disabled={disabled} />
                </td>
                {menu && (
                  <td className="px-1 py-1.5 text-right">
                    <RowMenu name={l.siteName} actions={menu(l)} disabled={disabled} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <div className="border-t p-2 text-center">
          <Button size="sm" variant="ghost" onClick={() => setLimit((n) => n + STEP)}>
            Show {formatNumber(Math.min(STEP, rows.length - limit))} more
          </Button>
        </div>
      )}
    </div>
  )
}

const stamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Phoenix" })

function Imports({ imports, onUndo }: { imports: LinkImport[]; onUndo: ((l: LinkImport) => void) | null }) {
  return (
    <details className="rounded-lg border bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer font-medium marker:text-muted-foreground">Lists you added or imported</summary>
      <ul className="mt-2 divide-y">
        {imports.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <div className="min-w-0">
              <p className="truncate">{l.fileName ?? "Pasted links"}</p>
              <p className="text-xs text-muted-foreground">
                {formatNumber(l.added)} {l.added === 1 ? "link" : "links"} · {MADE_BY_LABELS[l.madeBy]} ·{" "}
                {stamp.format(new Date(l.createdAt))}
                {l.by && ` · ${l.by}`}
              </p>
            </div>
            {l.undone ? (
              <span className="text-xs text-muted-foreground">Taken back</span>
            ) : (
              onUndo && (
                <Button size="sm" variant="ghost" onClick={() => onUndo(l)}>
                  <Undo2 /> Take back
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}
