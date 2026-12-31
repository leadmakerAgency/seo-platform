"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { REJECT_LABELS, REJECT_REASONS, type RejectReason } from "../../constants"
import { reviewWeeklySites } from "../actions"
import { POST_TYPE_LABELS, WEEKLY_POST_TYPES, type PostType, type SearchMode } from "../constants"

/** What gets posted on a site: one or more of the weekly types. */
export function PostTypePicker({
  value,
  onChange,
  disabled = false,
  labelledBy,
}: {
  value: PostType[]
  onChange: (next: PostType[]) => void
  disabled?: boolean
  labelledBy: string
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-1.5">
      {WEEKLY_POST_TYPES.map((t) => {
        const on = value.includes(t)
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
            className={cn(
              "h-7 rounded-md border px-2 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/35 disabled:opacity-60",
              on
                ? "border-primary/40 bg-brand-soft font-medium text-foreground"
                : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {POST_TYPE_LABELS[t]}
          </button>
        )
      })}
    </div>
  )
}

export function RejectWeeklyDialog({
  ids,
  mode,
  onClose,
  onDone,
}: {
  /** Null: closed. */
  ids: string[] | null
  mode: SearchMode
  onClose: () => void
  onDone: () => void
}) {
  const [reason, setReason] = useState<RejectReason | "">("")
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const n = ids?.length ?? 0

  function submit() {
    if (!ids) return
    if (!reason) {
      setError("Pick a reason.")
      return
    }
    startTransition(async () => {
      const r = await reviewWeeklySites(ids, "reject", mode, reason, note)
      if (!r.ok) {
        setError(r.error)
        return
      }
      toast.success(`Rejected ${formatNumber(r.data.changed)} ${r.data.changed === 1 ? "site" : "sites"}.`)
      setReason("")
      setNote("")
      setError(null)
      onDone()
    })
  }

  return (
    <Dialog open={Boolean(ids)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reject {n === 1 ? "this site" : `${formatNumber(n)} sites`}</DialogTitle>
          <DialogDescription>
            New searches won&apos;t bring it back. You can restore it from Rejected.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="weekly-reject-reason">Reason</FieldLabel>
            <Select value={reason} onValueChange={(v) => setReason(v as RejectReason)}>
              <SelectTrigger id="weekly-reject-reason" className="w-full">
                <SelectValue placeholder="Pick a reason" />
              </SelectTrigger>
              <SelectContent>
                {REJECT_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r === "not_accepting" ? "Not accepting posts" : REJECT_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="weekly-reject-note">Note (optional)</FieldLabel>
            <Textarea
              id="weekly-reject-note"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anything the next person should know"
            />
          </Field>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            Reject
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
