"use client"

import { CalendarDays, CircleAlert, Upload } from "@/components/icons"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { PlatformLogo } from "@/components/brand/platform-icons"
import { StatusDot, StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatNumber } from "@/lib/format"
import { STATUS_META, TARGET_META } from "../constants"
import type { ApprovalMode, PostRow } from "../queries"
import { formatInZone } from "../time"
import { bulkUpdatePosts, importPosts, requestApproval, type ImportRow } from "../upgrade-actions"
import { APPROVAL_META, labelDotStyle } from "../upgrade-constants"
import type { Label, Member } from "../upgrade-queries"
import { useConfirm } from "./confirm"

const titleOf = (p: Pick<PostRow, "title" | "content">) => p.title || p.content.replace(/\s+/g, " ").trim().slice(0, 90) || "Untitled post"

/**
 * The rows of the Posts list, with a tick box each. Ticking rows shows one quiet bar: move by
 * days, label, owner, send for approval, delete. Every change says what it will do first.
 */
export function PostRows({
  clientId,
  posts,
  hrefs,
  tz,
  labels,
  team,
  reach,
  approvalMode,
  canWrite,
}: {
  clientId: string
  posts: PostRow[]
  /** post id → its page */
  hrefs: Record<string, string>
  tz: string
  labels: Label[]
  team: Member[]
  /** post id → people reached (only posts with results) */
  reach: Record<string, number>
  approvalMode: ApprovalMode
  canWrite: boolean
}) {
  const router = useRouter()
  const confirm = useConfirm()
  const [, startTransition] = useTransition()
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [days, setDays] = useState("7")
  const showReach = Object.keys(reach).length > 0
  const chosen = posts.filter((p) => picked.includes(p.id))
  const drafts = chosen.filter((p) => p.status === "draft" || p.status === "cancelled")
  const all = picked.length === posts.length && posts.length > 0

  const run = async (work: () => Promise<{ ok: true; data?: { changed?: number } } | { ok: false; error: string }>, done: (n: number) => string) => {
    setBusy(true)
    try {
      const r = await work()
      if (!r.ok) return void toast.error(r.error, { duration: 10_000 })
      toast.success(done(r.data?.changed ?? picked.length))
      setPicked([])
      startTransition(() => router.refresh())
    } finally {
      setBusy(false)
    }
  }
  const plural = (n: number) => `${formatNumber(n)} ${n === 1 ? "post" : "posts"}`

  return (
    <div className="flex flex-col gap-2">
      {canWrite && picked.length > 0 && (
        <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow-sm" role="region" aria-label="Change the ticked posts">
          <span className="font-medium tabular-nums">{plural(picked.length)} ticked</span>
          <span className="flex items-center gap-1">
            <Input type="number" value={days} onChange={(e) => setDays(e.target.value)} className="h-8 w-[72px] tabular-nums" aria-label="Days to move by (a minus moves earlier)" />
            <Button
              size="sm"
              variant="outline"
              disabled={busy || drafts.length === 0 || !Number.parseInt(days, 10)}
              title={drafts.length === 0 ? "Only drafts with a date can be moved here" : undefined}
              onClick={async () => {
                const n = Number.parseInt(days, 10)
                const yes = await confirm({
                  title: `Move ${plural(drafts.length)} by ${Math.abs(n)} ${Math.abs(n) === 1 ? "day" : "days"} ${n > 0 ? "later" : "earlier"}?`,
                  description: "Only drafts with a date move. Scheduled posts are changed one at a time, on their own page or by dragging on the calendar.",
                  action: "Move them",
                })
                if (yes) await run(() => bulkUpdatePosts(clientId, drafts.map((p) => p.id), { shiftDays: n }), (c) => `${plural(c)} moved`)
              }}
            >
              Move days
            </Button>
          </span>
          {labels.length > 0 && (
            <Select value="" onValueChange={(v) => void run(() => bulkUpdatePosts(clientId, picked, { labelId: v === "none" ? null : v }), (c) => `Label set on ${plural(c)}`)}>
              <SelectTrigger size="sm" className="h-8 w-[130px]" aria-label="Set label" disabled={busy}>
                <SelectValue placeholder="Label" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No label</SelectItem>
                {labels.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value="" onValueChange={(v) => void run(() => bulkUpdatePosts(clientId, picked, { assigneeId: v === "none" ? null : v }), (c) => `Owner set on ${plural(c)}`)}>
            <SelectTrigger size="sm" className="h-8 w-[130px]" aria-label="Set owner" disabled={busy}>
              <SelectValue placeholder="Owner" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nobody</SelectItem>
              {team.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {approvalMode !== "off" && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || drafts.length === 0}
              onClick={async () => {
                const yes = await confirm({
                  title: `Send ${plural(drafts.length)} to the client?`,
                  description: "The client gets one email from LeadMaker with their private link and can approve them all at once. Each post needs an account and a date in the future.",
                  action: "Send for approval",
                })
                if (!yes) return
                await run(
                  async () => {
                    const r = await requestApproval(clientId, { posts: drafts.map((p) => p.id) })
                    if (!r.ok) return r
                    if (r.data.note) toast.warning(r.data.note, { duration: 15_000 })
                    return { ok: true, data: { changed: r.data.waiting } }
                  },
                  (c) => `${plural(c)} waiting on the client`,
                )
              }}
            >
              Send for approval
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:text-danger"
            disabled={busy}
            onClick={async () => {
              const deletable = chosen.filter((p) => ["draft", "cancelled", "failed"].includes(p.status))
              if (!deletable.length) return void toast.error("Only drafts, cancelled and failed posts can be deleted. Cancel a scheduled post first.")
              const yes = await confirm({
                title: `Delete ${plural(deletable.length)}?`,
                description: `${deletable.length === chosen.length ? "They are" : `${plural(chosen.length - deletable.length)} can't be deleted (scheduled or published) and stay. The rest are`} removed for good. This can't be undone.`,
                action: "Delete",
                danger: true,
              })
              if (yes) await run(() => bulkUpdatePosts(clientId, deletable.map((p) => p.id), { delete: true }), (c) => `${plural(c)} deleted`)
            }}
          >
            Delete
          </Button>
          <button type="button" className="ml-auto text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      )}

      <ul className="divide-y rounded-lg border bg-card">
        {canWrite && posts.length > 1 && (
          <li className="flex items-center gap-3 px-4 py-1.5 text-xs text-muted-foreground">
            <Checkbox checked={all} onCheckedChange={(v) => setPicked(v ? posts.map((p) => p.id) : [])} aria-label="Tick every post on this page" />
            Tick all on this page
          </li>
        )}
        {posts.map((p) => {
          const meta = STATUS_META[p.status]
          const when = p.publishedAt ?? p.scheduledFor
          const failed = p.targets.filter((t) => t.status === "failed").length
          const label = labels.find((l) => l.id === p.labelId)
          const waiting = p.status === "draft" && p.approval !== "none"
          return (
            <li key={p.id} className="flex items-center gap-3 px-4 transition-colors hover:bg-muted/40">
              {canWrite && (
                <Checkbox
                  checked={picked.includes(p.id)}
                  onCheckedChange={(v) => setPicked((x) => (v ? [...x, p.id] : x.filter((id) => id !== p.id)))}
                  aria-label={`Tick ${titleOf(p)}`}
                />
              )}
              <Link href={hrefs[p.id] ?? "#"} className="flex min-w-0 flex-1 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-[140px] shrink-0 text-sm text-muted-foreground tabular-nums">
                  {when ? (
                    formatInZone(when, tz)
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <CalendarDays className="size-3.5" />
                      No date
                    </span>
                  )}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  {label && <span className="size-2 shrink-0 rounded-full" style={labelDotStyle(label.slot)} title={label.name} aria-label={label.name} />}
                  <span className="truncate">{titleOf(p)}</span>
                </span>
                {showReach && <span className="w-[72px] shrink-0 text-right text-sm tabular-nums text-muted-foreground">{reach[p.id] !== undefined ? formatNumber(reach[p.id]) : ""}</span>}
                <span className="flex items-center gap-1.5">
                  {p.targets.map((t) => (
                    <span key={t.id} className="relative" title={`${t.accountName ?? t.platform}: ${TARGET_META[t.status].label}${t.error ? ` (${t.error})` : ""}`}>
                      <PlatformLogo platform={t.platform} className="size-4" />
                      {p.status !== "draft" && p.status !== "cancelled" && <StatusDot tone={TARGET_META[t.status].tone} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-card" />}
                    </span>
                  ))}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {failed > 0 && p.status !== "failed" && <CircleAlert className="size-4 text-danger" aria-label={`${failed} failed`} />}
                  {waiting && p.approval !== "none" ? <StatusTag tone={APPROVAL_META[p.approval].tone}>{APPROVAL_META[p.approval].label}</StatusTag> : <StatusTag tone={meta.tone}>{meta.label}</StatusTag>}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {showReach && <p className="text-right text-xs text-muted-foreground">The number before the logos is how many people a published post reached.</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------

/** One CSV line into cells: quotes, doubled quotes and commas inside quotes are handled. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const src = text.replace(/^\uFEFF/, "")
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === "," || c === ";" || c === "\t") {
      row.push(cell)
      cell = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++
      row.push(cell)
      if (row.some((x) => x.trim())) rows.push(row)
      row = []
      cell = ""
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim())) rows.push(row)
  return rows
}

function toRows(text: string): { rows: ImportRow[]; problem: string | null } {
  const table = parseCsv(text)
  if (table.length < 2) return { rows: [], problem: "The file needs a header row and at least one post." }
  const head = table[0].map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h))
  const iText = col("text", "post", "content", "caption", "post_content")
  if (iText < 0) return { rows: [], problem: 'The file needs a column called "text".' }
  const iDate = col("date", "day")
  const iTime = col("time")
  const iPlat = col("platforms", "platform", "accounts")
  const iTitle = col("name", "title", "internal name")
  return {
    problem: null,
    rows: table.slice(1, 201).map((r) => ({
      text: r[iText] ?? "",
      date: iDate >= 0 ? (r[iDate] ?? "").trim() : "",
      time: iTime >= 0 ? (r[iTime] ?? "").trim() : "",
      platforms: iPlat >= 0 ? (r[iPlat] ?? "").split(/[|/&+]|\s+and\s+/i).map((x) => x.trim()).filter(Boolean) : [],
      title: iTitle >= 0 ? (r[iTitle] ?? "").trim() || null : null,
    })),
  }
}

/** Import posts from a CSV file as drafts. Shows what will be made before anything is saved. */
export function ImportPosts({ clientId }: { clientId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<ImportRow[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ made: number; problems: string[] } | null>(null)

  const reset = () => {
    setRows([])
    setProblem(null)
    setResult(null)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) reset()
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Upload />
          Import
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Import posts from a file</DialogTitle>
          <DialogDescription>
            A CSV file with a header row. Columns: <b>text</b> (needed), <b>date</b> (2027-01-31), <b>time</b> (09:00), <b>platforms</b> (for example facebook|instagram|google) and <b>name</b>. Every row becomes a draft: nothing is scheduled or sent.
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="font-medium">{formatNumber(result.made)} {result.made === 1 ? "draft" : "drafts"} made.</p>
            {result.problems.length > 0 && (
              <ul className="max-h-[200px] list-disc overflow-y-auto pl-5 text-muted-foreground">
                {result.problems.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Input
              type="file"
              accept=".csv,text/csv,text/plain"
              aria-label="CSV file"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return reset()
                if (file.size > 1_000_000) return void setProblem("The file is larger than 1 MB. Split it into smaller files.")
                const parsed = toRows(await file.text())
                setRows(parsed.rows)
                setProblem(parsed.problem)
              }}
            />
            {problem && <p className="text-sm text-danger">{problem}</p>}
            {rows.length > 0 && (
              <div className="flex flex-col gap-1 text-sm">
                <p className="font-medium">{formatNumber(rows.length)} {rows.length === 1 ? "post" : "posts"} found (200 at most per file). The first ones:</p>
                <ul className="max-h-[180px] divide-y overflow-y-auto rounded-md border">
                  {rows.slice(0, 5).map((r, i) => (
                    <li key={i} className="flex flex-col px-3 py-1.5">
                      <span className="text-xs text-muted-foreground">
                        {r.date || "no date"} {r.time} {r.platforms.length ? `· ${r.platforms.join(", ")}` : "· no platform"}
                      </span>
                      <span className="truncate">{r.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          {result ? (
            <Button
              onClick={() => {
                setOpen(false)
                reset()
                router.refresh()
              }}
            >
              Done
            </Button>
          ) : (
            <Button
              disabled={busy || rows.length === 0}
              onClick={async () => {
                setBusy(true)
                const r = await importPosts(clientId, rows)
                setBusy(false)
                if (!r.ok) return void toast.error(r.error)
                setResult(r.data)
              }}
            >
              {busy ? "Importing…" : `Make ${formatNumber(rows.length)} ${rows.length === 1 ? "draft" : "drafts"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
