"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Pencil, Plus, Trash2 } from "@/components/icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { formatMonth } from "@/lib/dates"

import { deleteFixedCostAction, saveFixedCostAction } from "../actions"
import { money } from "../labels"
import type { FixedCost } from "../types"

type Draft = { id?: string; name: string; amount: string; startsMonth: string; endsMonth: string; split: boolean; note: string }

const toDraft = (f: FixedCost | null, currentMonth: string): Draft =>
  f
    ? {
        id: f.id,
        name: f.name,
        amount: String(f.amount_usd),
        startsMonth: f.starts_month.slice(0, 7),
        endsMonth: f.ends_month?.slice(0, 7) ?? "",
        split: f.split === "even_active",
        note: f.note ?? "",
      }
    : { name: "", amount: "", startsMonth: currentMonth.slice(0, 7), endsMonth: "", split: true, note: "" }

/**
 * Monthly bills that don't come from a ledger (Zernio's plan is read from Zernio; this is for the
 * rest: hosting, tools, subscriptions). Each can be split evenly across active clients.
 */
export function FixedCosts({ items, currentMonth }: { items: FixedCost[]; currentMonth: string }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [pending, start] = useTransition()
  const [removing, startRemove] = useTransition()

  const active = (f: FixedCost) => f.starts_month <= currentMonth && (!f.ends_month || f.ends_month >= currentMonth)

  function open(f: FixedCost | null) {
    setErrors({})
    setDraft(toDraft(f, currentMonth))
  }

  function save() {
    if (!draft) return
    setErrors({})
    start(async () => {
      const r = await saveFixedCostAction({
        id: draft.id,
        name: draft.name,
        amount: draft.amount,
        startsMonth: draft.startsMonth,
        endsMonth: draft.endsMonth,
        split: draft.split ? "even_active" : "none",
        note: draft.note,
      })
      if (!r.ok) {
        setErrors(r.fields ?? { form: r.error })
        return
      }
      setDraft(null)
      toast.success(r.message ?? "Saved")
    })
  }

  function remove(f: FixedCost) {
    if (!window.confirm(`Remove “${f.name}”? Past months lose this bill too. To stop it from now on, set a last month instead.`)) return
    startRemove(async () => {
      const r = await deleteFixedCostAction(f.id)
      if (r.ok) toast.success(r.message ?? "Removed")
      else toast.error(r.error)
    })
  }

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-card px-4 py-5 text-sm text-muted-foreground">
          No fixed bills yet. Add hosting, tools or subscriptions so the totals show everything you pay.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {items.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 font-medium">
                  {f.name}
                  {!active(f) && <Badge variant="outline">{f.starts_month > currentMonth ? "Not started" : "Ended"}</Badge>}
                </span>
                <span className="text-xs text-muted-foreground">
                  From {formatMonth(f.starts_month, true)}
                  {f.ends_month ? ` to ${formatMonth(f.ends_month, true)}` : ""} ·{" "}
                  {f.split === "even_active" ? "Split across active clients" : "Not split"}
                  {f.note ? ` · ${f.note}` : ""}
                </span>
              </div>
              <span className="tabular-nums">{money(f.amount_usd)}/month</span>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${f.name}`} onClick={() => open(f)}>
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.name}`} disabled={removing} onClick={() => remove(f)}>
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button variant="outline" size="sm" onClick={() => open(null)}>
          <Plus />
          Add a bill
        </Button>
      </div>

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit bill" : "Add a bill"}</DialogTitle>
            <DialogDescription>A cost you pay every month that the app can&apos;t read on its own.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form
              id="fixed-cost-form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                save()
              }}
            >
              <FieldGroup className="gap-4">
                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="fc-name">Name</FieldLabel>
                  <Input id="fc-name" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="DigitalOcean hosting" />
                  <FieldError errors={[errors.name ? { message: errors.name } : undefined]} />
                </Field>
                <Field data-invalid={Boolean(errors.amount)}>
                  <FieldLabel htmlFor="fc-amount">Per month (USD)</FieldLabel>
                  <Input id="fc-amount" inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="25.00" />
                  <FieldError errors={[errors.amount ? { message: errors.amount } : undefined]} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field data-invalid={Boolean(errors.startsMonth)}>
                    <FieldLabel htmlFor="fc-start">First month</FieldLabel>
                    <Input id="fc-start" type="month" value={draft.startsMonth} onChange={(e) => setDraft({ ...draft, startsMonth: e.target.value })} />
                    <FieldError errors={[errors.startsMonth ? { message: errors.startsMonth } : undefined]} />
                  </Field>
                  <Field data-invalid={Boolean(errors.endsMonth)}>
                    <FieldLabel htmlFor="fc-end">Last month</FieldLabel>
                    <Input id="fc-end" type="month" value={draft.endsMonth} onChange={(e) => setDraft({ ...draft, endsMonth: e.target.value })} />
                    <FieldDescription>Leave empty while you still pay it.</FieldDescription>
                    <FieldError errors={[errors.endsMonth ? { message: errors.endsMonth } : undefined]} />
                  </Field>
                </div>
                <Field orientation="horizontal">
                  <Checkbox id="fc-split" checked={draft.split} onCheckedChange={(v) => setDraft({ ...draft, split: v === true })} />
                  <div className="flex flex-col gap-0.5">
                    <FieldLabel htmlFor="fc-split">Split across active clients</FieldLabel>
                    <FieldDescription>Each onboarding or active client carries an equal share.</FieldDescription>
                  </div>
                </Field>
                <Field data-invalid={Boolean(errors.note)}>
                  <FieldLabel htmlFor="fc-note">Note (optional)</FieldLabel>
                  <Textarea id="fc-note" rows={2} maxLength={300} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
                  <FieldError errors={[errors.note ? { message: errors.note } : undefined]} />
                </Field>
                {errors.form && <p className="text-sm text-destructive">{errors.form}</p>}
              </FieldGroup>
            </form>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="fixed-cost-form" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
