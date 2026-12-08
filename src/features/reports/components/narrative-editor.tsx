"use client"

import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { Plus, Sparkles, Trash2 } from "@/components/icons"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { rewriteNarrative, saveNarrative } from "../actions"
import type { ReportNarrative } from "../types"

/**
 * Editing the report text in place (docs/plans/monthly-report/05-ai-text.md). `part` picks the
 * summary block or next month's plan; both save the whole text, so neither loses the other.
 * `children` is the read view, rendered on the server.
 */
export function NarrativeEditor({
  id,
  narrative,
  part,
  canRewrite,
  children,
}: {
  id: string
  narrative: ReportNarrative
  part: "summary" | "next"
  canRewrite: boolean
  children: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()
  const [rewriting, startRewrite] = useTransition()

  const rewrite = () =>
    startRewrite(async () => {
      const r = await rewriteNarrative(id)
      if (!r.ok) return void toast.error(r.error)
      toast.success("Claude rewrote the text")
    })

  if (!editing) {
    return (
      <div className="flex flex-col gap-3">
        {children}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)} disabled={rewriting}>
            {part === "summary" ? "Edit summary" : "Edit plan"}
          </Button>
          {part === "summary" && canRewrite && (
            <RewriteButton pending={rewriting} hasText={Boolean(narrative.summary)} onConfirm={rewrite} />
          )}
        </div>
      </div>
    )
  }

  const save = (next: ReportNarrative) =>
    startTransition(async () => {
      const r = await saveNarrative({ id, narrative: next })
      if (!r.ok) return void toast.error(r.error)
      toast.success("Saved")
      setEditing(false)
    })

  return part === "summary" ? (
    <SummaryForm narrative={narrative} pending={pending} onCancel={() => setEditing(false)} onSave={save} />
  ) : (
    <NextForm narrative={narrative} pending={pending} onCancel={() => setEditing(false)} onSave={save} />
  )
}

function RewriteButton({ pending, hasText, onConfirm }: { pending: boolean; hasText: boolean; onConfirm: () => void }) {
  const button = (
    <Button variant="outline" size="sm" disabled={pending} onClick={hasText ? undefined : onConfirm}>
      <Sparkles className={pending ? "animate-pulse" : undefined} />
      {pending ? "Claude is writing…" : hasText ? "Rewrite with Claude" : "Write with Claude"}
    </Button>
  )
  if (!hasText) return button
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{button}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Rewrite the report text?</AlertDialogTitle>
          <AlertDialogDescription>
            Claude writes the summary, both lists and next month&apos;s plan again from this report&apos;s
            numbers. The current text, including any edits, is replaced.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep the text</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Rewrite</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const toLines = (items: string[]) => items.join("\n")
const fromLines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean)

function FormButtons({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  return (
    <div className="flex gap-2">
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
        Cancel
      </Button>
    </div>
  )
}

function SummaryForm({
  narrative,
  pending,
  onCancel,
  onSave,
}: {
  narrative: ReportNarrative
  pending: boolean
  onCancel: () => void
  onSave: (n: ReportNarrative) => void
}) {
  const [summary, setSummary] = useState(narrative.summary)
  const [well, setWell] = useState(toLines(narrative.went_well))
  const [watching, setWatching] = useState(toLines(narrative.watching))
  const wellLines = fromLines(well)
  const watchLines = fromLines(watching)
  const tooMany = wellLines.length > 6 || watchLines.length > 6
  const tooLong = [...wellLines, ...watchLines].some((l) => l.length > 400)

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (tooMany || tooLong) return
        onSave({ ...narrative, summary: summary.trim(), went_well: wellLines, watching: watchLines })
      }}
    >
      <Field>
        <FieldLabel htmlFor="report-summary">Summary</FieldLabel>
        <Textarea id="report-summary" value={summary} onChange={(e) => setSummary(e.target.value)} rows={7} maxLength={2000} />
        <FieldDescription>
          Plain words to the client, as LeadMaker (&ldquo;we&rdquo;). A blank line starts a new paragraph.{" "}
          <span className="tabular-nums">{summary.length}/2,000</span>
        </FieldDescription>
      </Field>
      <div className="grid gap-4 @2xl:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="report-well">What went well</FieldLabel>
          <Textarea id="report-well" value={well} onChange={(e) => setWell(e.target.value)} rows={5} />
          <FieldDescription>One point per line, up to 6.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="report-watching">What we&apos;re watching</FieldLabel>
          <Textarea id="report-watching" value={watching} onChange={(e) => setWatching(e.target.value)} rows={5} />
          <FieldDescription>One point per line, up to 6.</FieldDescription>
        </Field>
      </div>
      {(tooMany || tooLong) && (
        <p className="text-sm text-danger">
          {tooMany ? "Keep each list to 6 points." : "Keep each point under 400 characters."}
        </p>
      )}
      <FormButtons pending={pending} onCancel={onCancel} />
    </form>
  )
}

function NextForm({
  narrative,
  pending,
  onCancel,
  onSave,
}: {
  narrative: ReportNarrative
  pending: boolean
  onCancel: () => void
  onSave: (n: ReportNarrative) => void
}) {
  const [rows, setRows] = useState(narrative.next_month.length ? narrative.next_month : [{ area: "", text: "" }])
  const set = (i: number, patch: Partial<{ area: string; text: string }>) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)))

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSave({
          ...narrative,
          next_month: rows.map((r) => ({ area: r.area.trim(), text: r.text.trim() })).filter((r) => r.area || r.text),
        })
      }}
    >
      <ul className="flex flex-col gap-3">
        {rows.map((row, i) => (
          <li key={i} className="grid gap-2 @xl:grid-cols-[180px_1fr_auto] @xl:items-start">
            <Input
              aria-label={`Area ${i + 1}`}
              placeholder="Area, e.g. Website"
              value={row.area}
              maxLength={60}
              onChange={(e) => set(i, { area: e.target.value })}
            />
            <Textarea
              aria-label={`Plan for area ${i + 1}`}
              placeholder="What we'll do next month"
              value={row.text}
              maxLength={600}
              rows={2}
              onChange={(e) => set(i, { text: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove area ${i + 1}`}
              onClick={() => setRows((r) => r.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FormButtons pending={pending} onCancel={onCancel} />
        {rows.length < 8 && (
          <Button type="button" variant="outline" size="sm" onClick={() => setRows((r) => [...r, { area: "", text: "" }])}>
            <Plus />
            Add area
          </Button>
        )}
      </div>
    </form>
  )
}
