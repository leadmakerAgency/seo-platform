"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Check, Copy, ExternalLink, Send } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Notice } from "@/features/reviews/components/bits"
import type { ActionResult } from "@/features/tasks/schemas"
import { sendReport } from "../actions"

/**
 * Send to client (approved or sent reports, admins and managers). Addresses are typed with
 * commas between them; the database cleans them again and keeps them for next time.
 */

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

function splitEmails(text: string) {
  return [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))]
}

export function SendPanel({
  id,
  to,
  cc,
  message,
  sent,
  emailReady,
  manager,
  send: sendAction = sendReport,
  title,
  about = "The email has the PDF attached and a link to read it online.",
}: {
  id: string
  to: string[]
  cc: string[]
  message: string | null
  /** Sent before: the button says Send again. */
  sent: boolean
  /** SendGrid and a sender address are set on the server. */
  emailReady: boolean
  manager: { name: string; email: string } | null
  /** The weekly report sends with its own action and words. */
  send?: (input: { id: string; to: string[]; cc: string[]; message: string }) => Promise<ActionResult>
  title?: string
  about?: string
}) {
  const [toText, setToText] = useState(to.join(", "))
  const [ccText, setCcText] = useState(cc.join(", "))
  const [note, setNote] = useState(message ?? "")
  const [problem, setProblem] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const send = () => {
    const toList = splitEmails(toText)
    const ccList = splitEmails(ccText).filter((e) => !toList.includes(e))
    const bad = [...toList, ...ccList].find((e) => !EMAIL.test(e))
    if (!toList.length) return setProblem("Add who the report goes to.")
    if (bad) return setProblem(`${bad} isn't an email address.`)
    if (toList.length > 5 || ccList.length > 5) return setProblem("Up to 5 people in To and 5 in CC.")
    setProblem(null)
    startTransition(async () => {
      const r = await sendAction({ id, to: toList, cc: ccList, message: note })
      if (!r.ok) return void toast.error(r.error)
      toast.success("Sending the report. It takes a few seconds.")
    })
  }

  return (
    <section aria-labelledby="send-title" className="rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="send-title" className="font-heading text-base font-semibold">
          {sent ? "Send it again" : (title ?? "Send to the client")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {about}
        </p>
      </div>

      {!emailReady ? (
        <div className="mt-3">
          <Notice>
            Email isn&apos;t set up on the server yet (SENDGRID_API_KEY and REPORTS_EMAIL_FROM). An admin
            can add them, then you can send. You can still download the PDF.
          </Notice>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="report-to">To</FieldLabel>
          <Input
            id="report-to"
            value={toText}
            onChange={(e) => setToText(e.target.value)}
            placeholder="owner@client.com"
            autoComplete="off"
            aria-invalid={!!problem || undefined}
          />
          <FieldDescription>Up to 5, with commas between them.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="report-cc">CC</FieldLabel>
          <Input
            id="report-cc"
            value={ccText}
            onChange={(e) => setCcText(e.target.value)}
            placeholder="Optional"
            autoComplete="off"
          />
          <FieldDescription>
            {manager?.email
              ? `Replies go to ${manager.name || manager.email}, the account manager.`
              : "This client has no account manager, so replies go to the sending address."}
          </FieldDescription>
        </Field>
        <Field className="md:col-span-2">
          <FieldLabel htmlFor="report-message">Message</FieldLabel>
          <Textarea
            id="report-message"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Optional. Leave it empty for the standard note: the report is ready, what's in it, and to reply with questions."
          />
        </Field>
      </div>
      {problem ? <FieldError className="mt-3">{problem}</FieldError> : null}
      <div className="mt-4 flex justify-end">
        <Button onClick={send} disabled={pending || !emailReady}>
          <Send />
          {pending ? "Sending…" : sent ? "Send again" : "Send report"}
        </Button>
      </div>
    </section>
  )
}

/** The client's online link, once the report has been sent. */
export function ClientLink({ url }: { url: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex min-w-0 items-center gap-1 rounded-md border bg-muted/40 py-1 pr-1 pl-3 text-sm">
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{url}</span>
      <Button
        variant="ghost"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setDone(true)
            setTimeout(() => setDone(false), 1200)
          } catch {
            toast.error("Couldn't copy. Select the link instead.")
          }
        }}
      >
        {done ? <Check className="text-success" /> : <Copy />}
        {done ? "Copied" : "Copy link"}
      </Button>
      <Button variant="ghost" size="sm" asChild>
        <a href={url} target="_blank" rel="noreferrer">
          <ExternalLink />
          Open
        </a>
      </Button>
    </div>
  )
}
