"use client"

import { Check, Clock, MessageSquare, Repeat, RotateCcw, Send, Tag, Undo2, UserRound } from "@/components/icons"
import { useRouter } from "next/navigation"
import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { PlatformLogo } from "@/components/brand/platform-icons"
import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { SocialPlatform } from "@/features/connections/constants"
import { formatNumber, formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ApprovalMode } from "../queries"
import { formatInZone } from "../time"
import {
  addComment,
  repeatPost,
  requestApproval,
  resolveComment,
  restoreVersion,
  setContentMeta,
  skipApproval,
  withdrawApproval,
} from "../upgrade-actions"
import { APPROVAL_META, labelDotStyle, type Approval } from "../upgrade-constants"
import type { ContentComment, ContentVersion, Label, Member, TargetMetrics } from "../upgrade-queries"
import { useConfirm } from "./confirm"

/**
 * The cards under a saved post or article: details (label, owner), client approval, notes,
 * results, repeat and history. Each card appears only when it has something to offer, so a
 * client with approval off and a post with no results shows two small cards, not six.
 */

export type ItemPanelsProps = {
  kind: "post" | "article"
  clientId: string
  id: string
  tz: string
  /** Still a draft (approval, repeat and restore only make sense then). */
  isDraft: boolean
  canWrite: boolean
  /** Admins and account managers: may approve in the client's place. */
  canSkip: boolean
  labels: Label[]
  team: Member[]
  labelId: string | null
  assigneeId: string | null
  approvalMode: ApprovalMode
  approval: Approval
  approvalBy: string | null
  approvalNote: string | null
  approvalDecidedAt: string | null
  /** When it is planned to go out (posts: needed before the client sees it). */
  when: string | null
  comments: ContentComment[]
  versions: ContentVersion[]
  /** Sent posts: results per account. */
  results?: { id: string; name: string; platform: SocialPlatform; metrics: TargetMetrics | null }[]
  /** Posts made by Repeat share a series. */
  inSeries?: boolean
  nowIso: string
}

export function ItemPanels(p: ItemPanelsProps) {
  const showApproval = p.isDraft && (p.approvalMode !== "off" || p.approval !== "none")
  const showResults = Boolean(p.results?.some((r) => r.metrics))
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <DetailsCard {...p} />
      {showApproval && <ApprovalCard {...p} />}
      <NotesCard {...p} />
      {showResults && <ResultsCard {...p} />}
      {p.kind === "post" && p.isDraft && p.canWrite && <RepeatCard {...p} />}
      {p.versions.length > 1 && <HistoryCard {...p} />}
    </div>
  )
}

function Card({ title, icon, description, children }: { title: string; icon?: ReactNode; description?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {icon}
          {title}
        </h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  )
}

/** Runs a Server Action, shows its error, refreshes the page's data on success. */
function useRun() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [, startTransition] = useTransition()
  const run = async (work: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) => {
    setBusy(true)
    try {
      const r = await work()
      if (!r.ok) {
        toast.error(r.error)
        return false
      }
      if (done) toast.success(done)
      startTransition(() => router.refresh())
      return true
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

// ---------------------------------------------------------------------------
// Details: label and owner
// ---------------------------------------------------------------------------

function DetailsCard({ kind, id, labels, team, labelId, assigneeId, canWrite }: ItemPanelsProps) {
  const { busy, run } = useRun()
  return (
    <Card title="Details" icon={<Tag className="size-4 text-muted-foreground" aria-hidden />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-xs text-muted-foreground">Label</span>
          <Select
            value={labelId ?? "none"}
            disabled={!canWrite || busy}
            onValueChange={(v) => void run(() => setContentMeta(kind, id, { labelId: v === "none" ? null : v }))}
          >
            <SelectTrigger aria-label="Label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No label</SelectItem>
              {labels.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  <span className="flex items-center gap-2">
                    <span className="size-2 rounded-full" style={labelDotStyle(l.slot)} aria-hidden />
                    {l.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {labels.length === 0 && <span className="text-xs text-muted-foreground">Add labels in Content → Settings.</span>}
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <UserRound className="size-3" aria-hidden />
            Owner
          </span>
          <Select
            value={assigneeId ?? "none"}
            disabled={!canWrite || busy}
            onValueChange={(v) => void run(() => setContentMeta(kind, id, { assigneeId: v === "none" ? null : v }))}
          >
            <SelectTrigger aria-label="Owner">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nobody yet</SelectItem>
              {team.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Client approval
// ---------------------------------------------------------------------------

function ApprovalCard({ kind, clientId, id, approval, approvalMode, approvalBy, approvalNote, approvalDecidedAt, canWrite, canSkip, when, tz, nowIso }: ItemPanelsProps) {
  const { busy, run } = useRun()
  const confirm = useConfirm()
  const [link, setLink] = useState<string | null>(null)
  const what = kind === "post" ? "post" : "article"
  const late = approval === "pending" && when !== null && when < nowIso

  const send = async () => {
    const yes = await confirm({
      title: "Send to the client for approval?",
      description: `The client gets an email from LeadMaker with their private link, where they approve this ${what} or ask for changes. Nothing goes out until they say yes.`,
      action: "Send for approval",
    })
    if (!yes) return
    await run(async () => {
      const r = await requestApproval(clientId, kind === "post" ? { posts: [id] } : { articles: [id] })
      if (!r.ok) return r
      setLink(r.data.link)
      if (r.data.note) toast.warning(r.data.note, { duration: 12_000 })
      else toast.success(r.data.emailed ? "Sent. The client got an email with their link." : "Waiting on the client.")
      return { ok: true }
    })
  }

  return (
    <Card
      title="Client approval"
      icon={<Send className="size-4 text-muted-foreground" aria-hidden />}
      description={approvalMode === "required" ? `Nothing goes out for this client without their OK.` : approvalMode === "optional" ? "Ask the client when you want a second pair of eyes." : undefined}
    >
      {approval !== "none" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusTag tone={late ? "danger" : APPROVAL_META[approval].tone}>{late ? "Approval overdue" : APPROVAL_META[approval].label}</StatusTag>
          {approval !== "pending" && (
            <span className="text-muted-foreground">
              {approvalBy ? `by ${approvalBy}` : ""}
              {approvalDecidedAt ? ` · ${formatRelative(approvalDecidedAt, new Date(nowIso))}` : ""}
            </span>
          )}
        </div>
      )}
      {approval === "changes_requested" && approvalNote && (
        <blockquote className="rounded-md border-l-2 border-danger bg-danger-soft px-3 py-2 text-sm whitespace-pre-wrap">{approvalNote}</blockquote>
      )}
      {approval === "approved" && kind === "post" && when && (
        <p className="text-sm text-muted-foreground">
          {when > nowIso
            ? `It goes out by itself on ${formatInZone(when, tz, { weekday: "short" })}. Edit it and the client is asked again.`
            : "Its time has passed. Pick a new time, or publish it now."}
        </p>
      )}
      {approval === "approved" && kind === "article" && <p className="text-sm text-muted-foreground">Ready to schedule or publish. Edit it and the client is asked again.</p>}
      {late && <p className="text-sm text-muted-foreground">Its time passed without an answer, so it was held. Pick a new time or ask the client again.</p>}
      {link && (
        <div className="flex gap-2">
          <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="The client's private link" className="h-8 text-xs" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy. Select the link and copy it."))}
          >
            Copy
          </Button>
        </div>
      )}
      {canWrite && (
        <div className="flex flex-wrap gap-2">
          {(approval === "none" || approval === "changes_requested") && (
            <Button size="sm" disabled={busy} onClick={send}>
              <Send />
              {approval === "changes_requested" ? "Send again" : "Send for approval"}
            </Button>
          )}
          {approval === "pending" && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => withdrawApproval(kind, id), "Taken back. It's a plain draft again.")}>
              <Undo2 />
              Take it back
            </Button>
          )}
          {canSkip && approval !== "approved" && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                const yes = await confirm({
                  title: "Approve without the client?",
                  description: `You are approving this ${what} in the client's place. It is written to the history with your name.`,
                  action: "Approve it",
                })
                if (yes) await run(() => skipApproval(kind, id), "Approved.")
              }}
            >
              <Check />
              Approve without the client
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function NotesCard({ kind, id, comments, canWrite, approvalMode, nowIso }: ItemPanelsProps) {
  const { busy, run } = useRun()
  const [body, setBody] = useState("")
  const [forClient, setForClient] = useState(false)
  const open = comments.filter((c) => !c.resolved)
  const done = comments.length - open.length
  const [showDone, setShowDone] = useState(false)
  const list = showDone ? comments : open

  return (
    <Card title="Notes" icon={<MessageSquare className="size-4 text-muted-foreground" aria-hidden />} description="For the team. A note the client wrote is marked.">
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">No notes{done ? " open" : " yet"}.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((c) => (
            <li
              key={c.id}
              className={cn(
                "flex flex-col gap-1 rounded-md border px-3 py-2 text-sm",
                c.fromClient ? "border-info/30 bg-info-soft" : c.visibility === "client" ? "bg-muted/40" : "bg-warning-soft/60 border-warning/20",
                c.resolved && "opacity-60",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground">
                <span>
                  <span className="font-medium text-foreground">{c.author}</span>
                  {c.fromClient ? " · client" : c.visibility === "client" ? " · the client can see this" : " · team only"}
                  {" · "}
                  {formatRelative(c.at, new Date(nowIso))}
                </span>
                {canWrite && (
                  <button type="button" disabled={busy} className="underline-offset-2 hover:underline" onClick={() => void run(() => resolveComment(c.id, !c.resolved))}>
                    {c.resolved ? "Reopen" : "Done"}
                  </button>
                )}
              </div>
              <p className="break-words whitespace-pre-wrap">{c.body}</p>
            </li>
          ))}
        </ul>
      )}
      {done > 0 && (
        <button type="button" className="w-fit text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setShowDone((v) => !v)}>
          {showDone ? "Hide finished notes" : `Show ${done} finished`}
        </button>
      )}
      {canWrite && (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!body.trim()) return
            if (await run(() => addComment(kind, id, body, forClient ? "client" : "internal"))) setBody("")
          }}
        >
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={4000} placeholder="Add a note for the team" aria-label="New note" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {approvalMode !== "off" ? (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" className="size-3.5 accent-[var(--primary)]" checked={forClient} onChange={(e) => setForClient(e.target.checked)} />
                The client can see this note
              </label>
            ) : (
              <span />
            )}
            <Button type="submit" size="sm" variant="outline" disabled={busy || !body.trim()}>
              Add note
            </Button>
          </div>
        </form>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

const METRICS: { key: keyof Omit<TargetMetrics, "syncedAt">; label: string }[] = [
  { key: "reach", label: "Reach" },
  { key: "impressions", label: "Views in feed" },
  { key: "views", label: "Video views" },
  { key: "likes", label: "Likes" },
  { key: "comments", label: "Comments" },
  { key: "shares", label: "Shares" },
  { key: "saves", label: "Saves" },
  { key: "clicks", label: "Clicks" },
]

function ResultsCard({ results, nowIso }: ItemPanelsProps) {
  const rows = (results ?? []).filter((r) => r.metrics)
  const shown = METRICS.filter((m) => rows.some((r) => (r.metrics![m.key] ?? 0) > 0))
  const last = rows.map((r) => r.metrics!.syncedAt).sort().at(-1)
  return (
    <Card title="Results" icon={<Clock className="size-4 text-muted-foreground" aria-hidden />} description={last ? `From the platforms, updated ${formatRelative(last, new Date(nowIso))}.` : undefined}>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No numbers yet. They usually appear within a day of publishing.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Account</th>
                {shown.map((m) => (
                  <th key={m.key} className="px-2 py-1 text-right font-medium">
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5 pr-3">
                    <span className="flex items-center gap-2">
                      <PlatformLogo platform={r.platform} className="size-3.5" />
                      <span className="max-w-[160px] truncate">{r.name}</span>
                    </span>
                  </td>
                  {shown.map((m) => (
                    <td key={m.key} className="px-2 py-1.5 text-right tabular-nums">
                      {r.metrics![m.key] === null ? "–" : formatNumber(r.metrics![m.key]!)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(results ?? []).some((r) => r.platform === "googlebusiness") && <p className="text-xs text-muted-foreground">Google gives no numbers for a single post.</p>}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Repeat
// ---------------------------------------------------------------------------

function RepeatCard({ id, when, inSeries }: ItemPanelsProps) {
  const { busy, run } = useRun()
  const confirm = useConfirm()
  const [every, setEvery] = useState<"week" | "month">("week")
  const [count, setCount] = useState("4")
  const n = Math.min(12, Math.max(1, Number.parseInt(count, 10) || 1))
  return (
    <Card
      title="Repeat"
      icon={<Repeat className="size-4 text-muted-foreground" aria-hidden />}
      description={`Makes dated draft copies you can edit one by one. Nothing is scheduled by this.${inSeries ? " This post is already part of a repeat." : ""}`}
    >
      {!when ? (
        <p className="text-sm text-muted-foreground">Give the post a date first.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Every
            <Select value={every} onValueChange={(v) => setEvery(v as "week" | "month")}>
              <SelectTrigger className="w-[120px]" aria-label="How often">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="week">Week</SelectItem>
                <SelectItem value="month">Month</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            Copies
            <Input type="number" min={1} max={12} value={count} onChange={(e) => setCount(e.target.value)} className="w-[80px] tabular-nums" />
          </label>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              const yes = await confirm({
                title: `Make ${n} ${n === 1 ? "copy" : "copies"}?`,
                description: `${n} draft ${n === 1 ? "copy" : "copies"}, one every ${every}, with the same text, files and accounts. Save your latest changes first: copies are made from the saved post.`,
                action: "Make copies",
              })
              if (yes) await run(() => repeatPost(id, every, n), `${n} draft ${n === 1 ? "copy" : "copies"} made. They are on the calendar.`)
            }}
          >
            Make copies
          </Button>
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function HistoryCard({ kind, clientId, versions, isDraft, canWrite, nowIso }: ItemPanelsProps) {
  const { busy, run } = useRun()
  const confirm = useConfirm()
  const [all, setAll] = useState(false)
  const list = all ? versions : versions.slice(0, 5)
  return (
    <Card title="Earlier versions" icon={<RotateCcw className="size-4 text-muted-foreground" aria-hidden />} description="The last 30 saves are kept.">
      <ol className="flex flex-col divide-y">
        {list.map((v, i) => (
          <li key={v.id} className="flex items-start justify-between gap-3 py-2 text-sm">
            <span className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">
                {i === 0 && !all ? "Current · " : ""}
                {formatRelative(v.at, new Date(nowIso))}
                {v.by ? ` · ${v.by}` : ""} · {formatNumber(v.words)} words
              </span>
              <span className="truncate">{v.preview || "(empty)"}</span>
            </span>
            {canWrite && isDraft && v !== versions[0] && (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={async () => {
                  const yes = await confirm({
                    title: "Bring this version back?",
                    description: "Its text replaces the current draft. The current text stays in this list, so you can go back again.",
                    action: "Bring it back",
                  })
                  // A full reload: the editor above holds the old text in memory and must start again from the restored one.
                  if (yes && (await run(() => restoreVersion(kind, clientId, v.id)))) window.location.reload()
                }}
              >
                Restore
              </Button>
            )}
          </li>
        ))}
      </ol>
      {versions.length > 5 && (
        <button type="button" className="w-fit text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${versions.length}`}
        </button>
      )}
    </Card>
  )
}
