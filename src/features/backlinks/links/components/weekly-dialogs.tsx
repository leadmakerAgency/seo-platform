"use client"

import { Plus } from "@/components/icons"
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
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
import { displayHost, siteKeyOf } from "../../site-key"
import { addWeeklySite, reviewWeeklySites } from "../actions"
import { POST_TYPE_LABELS, WEEKLY_POST_TYPES, type PostType, type SearchMode } from "../constants"
import { spaceOf, spaceProblem } from "../space"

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

const EMPTY = { url: "", name: "", postTypes: [] as PostType[], rulesNote: "", notes: "" }

export function AddWeeklySiteButton({ clientId }: { clientId: string }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [pending, startTransition] = useTransition()
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }))

  const raw = form.url.trim()
  const url = !raw || /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  const key = url ? siteKeyOf(url) : null
  const space = url ? spaceOf(url) : null
  const whole = url ? spaceProblem(url) : null

  function change(next: boolean) {
    setOpen(next)
    if (!next) {
      setForm(EMPTY)
      setErrors({})
    }
  }

  function submit() {
    setErrors({})
    startTransition(async () => {
      const r = await addWeeklySite(clientId, form)
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        return
      }
      toast.success("Added to the client's weekly sites.")
      change(false)
    })
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Add a site
      </Button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a weekly site</DialogTitle>
            <DialogDescription>
              A place where this client can post something new again and again. It&apos;s added as
              approved.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field data-invalid={Boolean(errors.url) || undefined}>
              <FieldLabel htmlFor="weekly-url">Website or topic place</FieldLabel>
              <Input
                id="weekly-url"
                value={form.url}
                onChange={(e) => set({ url: e.target.value })}
                placeholder="https://www.reddit.com/r/SkincareAddiction"
                autoFocus
              />
              {errors.url ? (
                <FieldError>{errors.url}</FieldError>
              ) : whole ? (
                <FieldDescription className="text-warning">{whole}</FieldDescription>
              ) : key ? (
                <FieldDescription>
                  {space
                    ? `Saved as ${space.name} on ${displayHost(key.siteKey)}`
                    : `Saved as ${displayHost(key.siteKey)}`}
                </FieldDescription>
              ) : raw ? (
                <FieldDescription>That doesn&apos;t look like a website address yet.</FieldDescription>
              ) : (
                <FieldDescription>
                  On a big site, paste the link of the topic place: a subreddit, a Quora Space, a
                  Pinterest board, a group.
                </FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="weekly-name">Name (optional)</FieldLabel>
              <Input
                id="weekly-name"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
                placeholder={space?.name ?? (key ? displayHost(key.siteKey) : "Skincare forum")}
                maxLength={120}
              />
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.postTypes) || undefined}>
              <FieldLabel id="weekly-types">What you&apos;ll post there</FieldLabel>
              <PostTypePicker
                labelledBy="weekly-types"
                value={form.postTypes}
                onChange={(postTypes) => set({ postTypes })}
              />
              {errors.postTypes && <FieldError>{errors.postTypes}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.rulesNote) || undefined}>
              <FieldLabel htmlFor="weekly-rules">The site&apos;s rules (optional)</FieldLabel>
              <Textarea
                id="weekly-rules"
                value={form.rulesNote}
                onChange={(e) => set({ rulesNote: e.target.value })}
                rows={2}
                maxLength={1000}
                placeholder="Links only in the weekly thread, no selling"
              />
              {errors.rulesNote && <FieldError>{errors.rulesNote}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.notes) || undefined}>
              <FieldLabel htmlFor="weekly-notes">Notes (optional)</FieldLabel>
              <Textarea
                id="weekly-notes"
                value={form.notes}
                onChange={(e) => set({ notes: e.target.value })}
                rows={2}
                maxLength={2000}
                placeholder="Why it fits this client. Never put passwords here."
              />
              {errors.notes && <FieldError>{errors.notes}</FieldError>}
            </Field>
            {errors.form && <p className="text-sm text-danger">{errors.form}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => change(false)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending || !key || Boolean(whole)}>
              {pending ? "Adding…" : "Add site"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
