"use client"

import {
  CalendarClock,
  CircleAlert,
  CircleCheck,
  Clock,
  Database,
  LoaderCircle,
  Plug,
  Radar,
  TriangleAlert,
} from "@/components/icons"
import Link from "next/link"
import { useId, useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { PlatformLogo } from "@/components/brand/platform-icons"
import { ProgressSweep, StageMark, useElapsed } from "@/components/common/run-progress-parts"
import { StatusTag, type Tone } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { formatNumber, formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { requestRankScan } from "../actions"
import type { ScanSources } from "../scan"
import type { ScanOverview, ScanSummary } from "../scan-queries"
import type { ScanSource } from "../scan-sources"

export const SOURCES: ScanSource[] = ["dataforseo", "search_console", "google_business"]
export const SOURCE_META: Record<ScanSource, { label: string; short: string }> = {
  dataforseo: { label: "DataForSEO", short: "DataForSEO" },
  search_console: { label: "Search Console", short: "Search Console" },
  google_business: { label: "Business Profile", short: "Business Profile" },
}
export const SCAN_ESTIMATE_USD = 0.15

export function SourceIcon({ source, className }: { source: ScanSource; className?: string }) {
  if (source === "search_console") return <PlatformLogo platform="googlesearchconsole" className={cn("size-3.5", className)} />
  if (source === "google_business") return <PlatformLogo platform="googlebusiness" className={cn("size-3.5", className)} />
  return <Database className={cn("size-3.5 text-muted-foreground", className)} aria-hidden />
}

/**
 * The scan's stages, in the order runScan works through them. rank_scans.step counts the
 * finished ones (beat(1) after DataForSEO … beat(4) after judging; 5 when done).
 */
const STAGES = [
  { key: "dataforseo", label: "DataForSEO", title: "Reading DataForSEO", detail: "The searches Google shows the website for, from DataForSEO Labs." },
  { key: "search_console", label: "Search Console", title: "Reading Search Console", detail: "Three months of searches and clicks from Google Search Console." },
  { key: "google_business", label: "Business Profile", title: "Reading Business Profile", detail: "What people searched for when the Maps listing showed up." },
  { key: "judge", label: "Judge keywords", title: "Judging keywords", detail: "Filling in search volumes, then marking each keyword Keep, Quick win, Brand, Watch or Skip." },
  { key: "finish", label: "Finish", title: "Finishing", detail: "Counting the results and comparing them with the last scan." },
] as const

/** The top of Rankings → Ranking now: what the scan is, its sources, and the scan in progress. */
export function ScanHeader({
  clientId,
  marketId = null,
  place = null,
  overview,
  connectionsHref,
  canManage,
  nowIso,
  download,
}: {
  clientId: string
  marketId?: string | null
  /** "Toronto" when the location shown isn't home. */
  place?: string | null
  overview: ScanOverview
  connectionsHref: string
  canManage: boolean
  nowIso: string
  /** The Download CSV control (built by the view, which knows the filters). */
  download: ReactNode
}) {
  const titleId = useId()
  const [pending, start] = useTransition()
  const { latest } = overview
  // One scan runs per client at a time; one for another location only blocks the button.
  const open = overview.openPlace ? null : overview.open
  const now = new Date(nowIso)

  // Remember the scan that was running, so its end gets a clear "finished" line.
  const openId = open?.id ?? null
  const [prevOpenId, setPrevOpenId] = useState(openId)
  const [finishedId, setFinishedId] = useState<string | null>(null)
  if (openId !== prevOpenId) {
    if (prevOpenId && !openId) setFinishedId(prevOpenId)
    setPrevOpenId(openId)
  }

  const scanBlocked = overview.openPlace
    ? `A scan for ${overview.openPlace.split(",")[0]} is running now. Scan here when it's done.`
    : open
    ? "A scan is running now."
    : !overview.hasWebsite && !overview.gscAccounts.some((a) => a.status === "connected") && !overview.hasGbp
      ? "Add the website, or connect Search Console or Business Profile first."
      : overview.manualUsed >= overview.manualLimit
        ? `This client has used its ${overview.manualLimit} scans this month. The monthly scan still runs.`
        : null

  // The newest scan that isn't running, when it failed but an older good scan is still shown.
  const newest = overview.history.find((h) => h.status !== "queued" && h.status !== "running")
  const newerFailed = !open && newest?.status === "failed" && latest && latest.id !== newest.id && latest.status !== "failed"

  const state: { tone: Tone; label: string } = open
    ? { tone: "brand", label: "Scanning" }
    : !latest
      ? { tone: "neutral", label: "Not scanned yet" }
      : latest.status === "failed" || newerFailed
        ? { tone: "danger", label: "Last scan failed" }
        : latest.status === "partial"
          ? { tone: "warning", label: "Partly read" }
          : { tone: "success", label: "Up to date" }

  const left = Math.max(0, overview.manualLimit - overview.manualUsed)

  return (
    <section
      aria-labelledby={titleId}
      className={cn("@container overflow-hidden rounded-lg border bg-card transition-colors", open && "border-primary/50")}
    >
      <div className="flex flex-col gap-4 p-4 @2xl:p-5">
        <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-start @3xl:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Radar className="icon-duo mt-0.5 size-8 shrink-0" aria-hidden />
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 id={titleId} className="font-heading text-lg leading-7 font-semibold">
                  What this client already ranks for{place ? ` in ${place}` : ""}
                </h2>
                <StatusTag tone={state.tone}>{state.label}</StatusTag>
              </div>
              <p className="max-w-[72ch] text-sm text-muted-foreground">
                Every search the website and the Maps listing show up for, from DataForSEO, Google Search Console and the
                Business Profile{place ? " (read for the home location only)" : ""}. Good ones are marked Keep, so
                they&apos;re never swapped out as weak.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-11 @3xl:shrink-0 @3xl:justify-end @3xl:pl-0">
            {download}
            {canManage && (
              <Button
                disabled={pending || Boolean(scanBlocked)}
                title={scanBlocked ?? undefined}
                onClick={() =>
                  start(async () => {
                    const r = await requestRankScan(clientId, marketId)
                    if (r.ok) toast.success("Scan started. It usually takes a minute or two.")
                    else toast.error(r.error)
                  })
                }
              >
                {open || pending ? <LoaderCircle className="animate-spin motion-reduce:animate-none" /> : <Radar />}
                {open ? "Scanning…" : "Scan now"}
              </Button>
            )}
          </div>
        </div>

        <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 pl-11 text-[13px]">
          <div className="flex items-center gap-1.5">
            <Clock className="size-4 text-muted-foreground" aria-hidden />
            <dt className="text-muted-foreground">Last scan</dt>
            <dd className="font-medium tabular-nums">{latest?.finished_at ? formatRelative(latest.finished_at, now) : "Never"}</dd>
          </div>
          {overview.settings && (
            <div className="flex items-center gap-1.5">
              <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
              <dt className="text-muted-foreground">Next automatic scan</dt>
              <dd className="font-medium tabular-nums">
                {overview.settings.scanAuto && overview.settings.scanNextAt
                  ? formatRelative(overview.settings.scanNextAt, now)
                  : overview.settings.scanAuto
                    ? "Not planned yet"
                    : "Monthly scans are off"}
              </dd>
            </div>
          )}
          {canManage && !open && (
            <div className="flex items-center gap-1.5">
              <Radar className="size-4 text-muted-foreground" aria-hidden />
              <dt className="text-muted-foreground">Manual scans left</dt>
              <dd className="font-medium tabular-nums">
                {left} of {overview.manualLimit} this month
              </dd>
            </div>
          )}
        </dl>
        {canManage && !open && (
          <p className="-mt-2 pl-11 text-xs text-muted-foreground">
            A scan costs about ${SCAN_ESTIMATE_USD.toFixed(2)} in DataForSEO. Search Console and Business Profile are free.
          </p>
        )}
      </div>

      <SourceGrid overview={overview} connectionsHref={connectionsHref} />

      {open ? (
        <ScanProgress scan={open} />
      ) : latest?.status === "failed" ? (
        <Outcome tone="danger" title="The last scan didn't finish">
          {latest.error ?? "Try again in a few minutes."}
        </Outcome>
      ) : newerFailed ? (
        <Outcome tone="danger" title="The newest scan didn't finish">
          The keywords below are from the scan before it{latest?.finished_at ? `, ${formatRelative(latest.finished_at, now)}` : ""}.
        </Outcome>
      ) : latest && finishedId === latest.id ? (
        <Outcome tone={latest.status === "partial" ? "warning" : "success"} title="Scan finished">
          {formatNumber(latest.counts.total ?? 0)} {latest.counts.total === 1 ? "keyword" : "keywords"} found
          {latest.counts.keep ? `, ${formatNumber(latest.counts.keep)} marked Keep` : ""}.
          {latest.status === "partial" ? " One of the sources didn't work this time; see above." : ""}
        </Outcome>
      ) : null}
    </section>
  )
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

type SourceView = { tone: Tone; tag: string; detail: string; connect: boolean }

function sourceView(s: ScanSource, overview: ScanOverview): SourceView {
  const st = (overview.latest?.sources ?? {})[s]
  const gscConnected = overview.gscAccounts.some((a) => a.status === "connected")
  const connectedNow = s === "search_console" ? gscConnected : s === "google_business" ? overview.hasGbp : overview.hasWebsite
  const shortDate = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" })

  if (!st || (st.state === "not_connected" && connectedNow && s !== "dataforseo")) {
    if (s === "dataforseo")
      return connectedNow
        ? { tone: "neutral", tag: "Ready", detail: "Read on the next scan.", connect: false }
        : { tone: "neutral", tag: "No website", detail: "Add the client's website to read DataForSEO.", connect: false }
    return connectedNow
      ? { tone: "success", tag: "Connected", detail: "Read on the next scan.", connect: false }
      : { tone: "neutral", tag: "Not connected", detail: "Connect it for the most complete picture.", connect: true }
  }
  switch (st.state) {
    case "done":
      return {
        tone: "success",
        tag: `${formatNumber(st.count ?? 0)} ${s === "dataforseo" ? (st.count === 1 ? "keyword" : "keywords") : st.count === 1 ? "search" : "searches"}`,
        detail:
          s === "dataforseo"
            ? st.data_date
              ? `Google data from ${shortDate(st.data_date)}.`
              : "From DataForSEO Labs."
            : s === "search_console"
              ? "Searches and clicks, last 3 months."
              : "Searches on Maps, last 3 months.",
        connect: false,
      }
    case "no_data":
      return {
        tone: "neutral",
        tag: "No data",
        detail: s === "dataforseo" ? "No data for this site yet; common for small sites." : "Connected, but nothing was found.",
        connect: false,
      }
    case "not_connected":
      return { tone: "neutral", tag: "Not connected", detail: "Connect it for the most complete picture.", connect: true }
    case "failed":
      return { tone: "danger", tag: "Didn't work", detail: st.error ?? "Didn't work this time.", connect: false }
    default:
      return { tone: "neutral", tag: "Skipped", detail: st.error ?? "Skipped on the last scan.", connect: false }
  }
}

function SourceGrid({ overview, connectionsHref }: { overview: ScanOverview; connectionsHref: string }) {
  return (
    <ul
      aria-label="Sources"
      className="grid grid-cols-1 divide-y border-t bg-muted/30 @2xl:grid-cols-3 @2xl:divide-x @2xl:divide-y-0"
    >
      {SOURCES.map((s) => {
        const v = sourceView(s, overview)
        return (
          <li key={s} className="flex min-w-0 flex-col gap-1.5 px-4 py-3 @2xl:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <SourceIcon source={s} className="size-4" />
              <span className="truncate text-sm font-medium">{SOURCE_META[s].label}</span>
              <StatusTag tone={v.tone} className="ml-auto tabular-nums">
                {v.tag}
              </StatusTag>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-2">
              <p className="min-w-0 text-xs text-muted-foreground" title={v.detail}>
                {v.detail}
              </p>
              {v.connect && (
                <Button asChild size="sm" variant="outline" className="h-7 shrink-0">
                  <Link href={connectionsHref}>
                    <Plug />
                    Connect
                  </Link>
                </Button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

function stageResult(key: (typeof STAGES)[number]["key"], sources: ScanSources): string | null {
  if (key !== "dataforseo" && key !== "search_console" && key !== "google_business") return null
  const st = sources[key]
  if (!st) return null
  if (st.state === "done") return `${formatNumber(st.count ?? 0)} found`
  if (st.state === "no_data") return "No data"
  if (st.state === "not_connected") return "Not connected"
  if (st.state === "failed") return "Didn't work"
  return "Skipped"
}

/** The scan in progress: stage, step count, a thick segmented bar and the stages. */
function ScanProgress({ scan }: { scan: ScanSummary }) {
  const queued = scan.status === "queued"
  const done = Math.min(STAGES.length, Math.max(0, scan.step ?? 0))
  const current = Math.min(STAGES.length - 1, done)
  const stage = STAGES[current]
  const title = queued ? "Starting the scan" : stage.title
  const detail = queued ? "It begins in a moment." : stage.detail
  const elapsed = useElapsed(scan.created_at)
  const sources = (scan.sources ?? {}) as ScanSources

  return (
    <div className="flex flex-col gap-4 border-t bg-card p-4 @2xl:px-5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3">
        <LoaderCircle
          aria-hidden
          className="icon-duo mt-0.5 size-6 animate-spin [animation-duration:1.6s] motion-reduce:animate-none"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[15px] leading-[22px] font-semibold">{title}</p>
          <p className="text-[13px] text-muted-foreground">{detail}</p>
        </div>
        <div className="flex flex-col items-end gap-0.5 pl-1 text-right">
          {queued ? (
            <span className="font-heading text-[15px] leading-[30px] font-semibold text-muted-foreground">Starting</span>
          ) : (
            <span className="font-heading text-[26px] leading-[30px] font-semibold tabular-nums">
              {current + 1}
              <span className="text-[15px] text-muted-foreground"> of {STAGES.length}</span>
            </span>
          )}
          <span className="text-xs text-muted-foreground tabular-nums">
            {done} {done === 1 ? "step" : "steps"} done
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label="Scan progress"
          aria-valuemin={0}
          aria-valuemax={STAGES.length}
          aria-valuenow={done}
          aria-valuetext={`Step ${current + 1} of ${STAGES.length}: ${title}`}
          className="grid grid-cols-5 gap-1.5"
        >
          {STAGES.map((s, i) => (
            <span key={s.key} className="relative h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              {i < done && <span className="absolute inset-0 rounded-full bg-primary" />}
              {i === current && <ProgressSweep />}
            </span>
          ))}
        </div>
        <ol aria-label="Stages" className="grid grid-cols-5 gap-1.5">
          {STAGES.map((s, i) => {
            const state = i < done ? "done" : i === current ? "current" : "next"
            const result = state === "done" ? stageResult(s.key, sources) : state === "current" && !queued ? "Working…" : null
            return (
              <li key={s.key} aria-current={state === "current" ? "step" : undefined} className="flex min-w-0 items-start gap-1.5 text-xs">
                <span className="mt-px hidden @lg:block">
                  <StageMark state={state} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={cn("leading-4", state === "current" ? "font-medium text-foreground" : "text-muted-foreground")}>
                    {s.label}
                    <span className="sr-only">{state === "done" ? " (done)" : state === "current" ? " (in progress)" : ""}</span>
                  </span>
                  {result && <span className="hidden text-muted-foreground tabular-nums @xl:inline">{result}</span>}
                </span>
              </li>
            )
          })}
        </ol>
      </div>

      <p className="text-xs text-muted-foreground tabular-nums">
        Usually a minute or two; this page updates by itself.
        {elapsed && <span> · {elapsed}</span>}
      </p>
      <p role="status" className="sr-only">
        {title}
      </p>
    </div>
  )
}

function Outcome({ tone, title, children }: { tone: "success" | "warning" | "danger"; title: string; children: ReactNode }) {
  const Icon = tone === "success" ? CircleCheck : tone === "warning" ? TriangleAlert : CircleAlert
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 border-t px-4 py-3 text-sm @2xl:px-5",
        tone === "success" ? "bg-success-soft" : tone === "warning" ? "bg-warning-soft" : "bg-danger-soft",
      )}
    >
      <Icon
        className={cn("mt-0.5 size-5 shrink-0", tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : "text-danger")}
        aria-hidden
      />
      <p className="min-w-0">
        <span className="font-semibold">{title}</span>
 · {children}
      </p>
    </div>
  )
}
