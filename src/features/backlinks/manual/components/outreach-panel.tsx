"use client"

import { ArrowUpRight, Send, Sparkles } from "@/components/icons"
import { useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { displayUrl } from "@/lib/format"
import { draftPitch } from "../actions"
import { OUTREACH_LABELS, OUTREACH_STATUSES, type OutreachStatus } from "../constants"
import { mailLink } from "../pitch-text"
import { CopyButton } from "./bits"

/** Google's rule for a placement someone paid for. */
export const PAID_LINK_RULE =
  "Paid links need a sponsored or nofollow mark. Ask the site to add it when the client pays."

export type OutreachForm = {
  status: OutreachStatus
  name: string
  email: string
  url: string
  contactedOn: string
  priceAsked: string
  subject: string
  pitch: string
}

const EMAIL = /^\S+@\S+\.\S+$/

/** Who to ask, what they said, and the email. Saved with the listing's details; a person sends it. */
export function OutreachPanel({
  submissionId,
  page,
  form: f,
  onChange,
  followUp,
  onFollowUp,
  today,
  canWork,
}: {
  submissionId: string
  /** The page the client should be on, e.g. a best-of list. */
  page: { url: string; title: string | null } | null
  form: OutreachForm
  onChange: (patch: Partial<OutreachForm>) => void
  followUp: string
  onFollowUp: (v: string) => void
  today: string
  canWork: boolean
}) {
  const [pending, startTransition] = useTransition()
  const email = f.email.trim()

  function write() {
    startTransition(async () => {
      const r = await draftPitch(submissionId)
      if (!r.ok) toast.error(r.error)
      else {
        onChange({ subject: r.data.subject, pitch: r.data.body })
        toast.success("Draft ready. Read it, change what you like, then save.")
      }
    })
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border p-4" aria-label="Contact">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">Ask the site</h3>
        {page && (
          <a
            href={page.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex w-fit max-w-full items-center gap-1 text-[13px] text-brand hover:underline"
          >
            <span className="truncate">{page.title || displayUrl(page.url)}</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
          </a>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="out-status">Where it stands</FieldLabel>
          <Select value={f.status} onValueChange={(v) => onChange({ status: v as OutreachStatus })} disabled={!canWork}>
            <SelectTrigger id="out-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OUTREACH_STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {OUTREACH_LABELS[st]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="out-follow">Follow up on</FieldLabel>
          <Input
            id="out-follow"
            type="date"
            value={followUp}
            onChange={(e) => onFollowUp(e.target.value)}
            disabled={!canWork}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="out-name">Contact name</FieldLabel>
          <Input
            id="out-name"
            value={f.name}
            maxLength={120}
            onChange={(e) => onChange({ name: e.target.value })}
            disabled={!canWork}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="out-email">Email</FieldLabel>
          <Input
            id="out-email"
            type="email"
            value={f.email}
            maxLength={200}
            onChange={(e) => onChange({ email: e.target.value })}
            placeholder="editor@example.com"
            disabled={!canWork}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="out-url">Or their contact form</FieldLabel>
          <Input
            id="out-url"
            value={f.url}
            maxLength={1000}
            onChange={(e) => onChange({ url: e.target.value })}
            placeholder="https://"
            disabled={!canWork}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="out-price">Price they asked (USD)</FieldLabel>
          <Input
            id="out-price"
            inputMode="decimal"
            value={f.priceAsked}
            onChange={(e) => onChange({ priceAsked: e.target.value })}
            placeholder="Leave empty if free"
            disabled={!canWork}
          />
        </Field>
        {f.status !== "not_started" && (
          <Field>
            <FieldLabel htmlFor="out-on">Contacted on</FieldLabel>
            <Input
              id="out-on"
              type="date"
              value={f.contactedOn}
              max={today}
              onChange={(e) => onChange({ contactedOn: e.target.value })}
              disabled={!canWork}
            />
          </Field>
        )}
      </div>
      {(Number(f.priceAsked) > 0 || f.status === "asked_to_pay") && (
        <p className="text-[13px] text-warning">{PAID_LINK_RULE}</p>
      )}

      <div className="flex flex-col gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-medium">The email</h4>
          {canWork && (
            <Button size="sm" variant="outline" onClick={write} disabled={pending}>
              <Sparkles /> {pending ? "Writing…" : f.pitch ? "Write it again" : "Write the email"}
            </Button>
          )}
        </div>
        <Field>
          <FieldLabel htmlFor="out-subject" className="justify-between">
            Subject <CopyButton value={f.subject} label="the subject" />
          </FieldLabel>
          <Input
            id="out-subject"
            value={f.subject}
            maxLength={200}
            onChange={(e) => onChange({ subject: e.target.value })}
            disabled={!canWork}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="out-pitch" className="justify-between">
            Text <CopyButton value={f.pitch} label="the email" />
          </FieldLabel>
          <Textarea
            id="out-pitch"
            value={f.pitch}
            rows={8}
            maxLength={4000}
            onChange={(e) => onChange({ pitch: e.target.value })}
            disabled={!canWork}
          />
          <FieldDescription>
            Nothing is sent from here. Read it, then send it yourself and set &ldquo;Contacted&rdquo;.
          </FieldDescription>
        </Field>
        {EMAIL.test(email) && f.pitch.trim() && (
          <Button asChild size="sm" variant="outline" className="self-start">
            <a href={mailLink(email, { subject: f.subject, body: f.pitch })}>
              <Send /> Open in your mail
            </a>
          </Button>
        )}
      </div>
    </section>
  )
}
