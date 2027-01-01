"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { editReportLink } from "../actions"
import { POST_TYPE_LABELS, type PostType } from "../constants"
import type { ReportLink } from "../sheet"

/** Correct one saved link of the report. */
export function EditLinkDialog({
  clientId,
  link,
  today,
  onClose,
}: {
  clientId: string
  link: ReportLink
  today: string
  onClose: () => void
}) {
  // Relevance is only known for one of the client's weekly sites, and that site gives the name.
  const ownName = link.onTopic === null
  const [f, setF] = useState({
    type: link.sheet as PostType,
    siteName: link.siteName,
    url: link.url,
    liveOn: link.liveOn,
    targetUrl: link.targetUrl ?? "",
    title: link.title ?? "",
  })
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [pending, startTransition] = useTransition()
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  function save() {
    setErrors({})
    startTransition(async () => {
      const r = await editReportLink(clientId, { ...f, id: link.id, siteName: ownName ? f.siteName : null })
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        return
      }
      toast.success("Link saved.")
      onClose()
    })
  }

  const text = (key: "siteName" | "url" | "targetUrl" | "title", label: string, max: number) => (
    <Field data-invalid={Boolean(errors[key]) || undefined}>
      <FieldLabel htmlFor={`link-${key}`}>{label}</FieldLabel>
      <Input id={`link-${key}`} value={f[key]} maxLength={max} onChange={(e) => set({ [key]: e.target.value })} />
      {errors[key] && <FieldError>{errors[key]}</FieldError>}
    </Field>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit link</DialogTitle>
          <DialogDescription>{link.siteName}</DialogDescription>
        </DialogHeader>
        <form
          id="edit-link"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          {text("url", "Live link", 2000)}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.type) || undefined}>
              <FieldLabel htmlFor="link-type">Type</FieldLabel>
              <Select value={f.type} onValueChange={(v) => set({ type: v as PostType })}>
                <SelectTrigger id="link-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(POST_TYPE_LABELS) as PostType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {POST_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.type && <FieldError>{errors.type}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.liveOn) || undefined}>
              <FieldLabel htmlFor="link-day">Live on</FieldLabel>
              <Input id="link-day" type="date" max={today} value={f.liveOn} onChange={(e) => set({ liveOn: e.target.value })} />
              {errors.liveOn && <FieldError>{errors.liveOn}</FieldError>}
            </Field>
          </div>
          {ownName && text("siteName", "Website", 200)}
          {text("targetUrl", "Page linked to (optional)", 1000)}
          {text("title", "Title (optional)", 300)}
          {errors.form && (
            <p role="alert" className="text-sm text-destructive">
              {errors.form}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="edit-link" disabled={pending}>
            {pending ? "Saving…" : "Save link"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
