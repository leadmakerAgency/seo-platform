"use client"

import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { Check, Copy } from "@/components/icons"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { saveReviewSettings, setReviewIntake } from "../actions"
import { TEMPLATE_HELP } from "../constants"
import type { ReviewSettings } from "../queries"
import type { SettingsInput } from "../schemas"

/** Review links, request messages, private feedback and reply style for one client. */
export function SettingsForm({
  clientId,
  businessName,
  settings,
  canEdit,
}: {
  clientId: string
  businessName: string
  settings: ReviewSettings
  canEdit: boolean
}) {
  const [v, setV] = useState<SettingsInput>({
    google_review_url: settings.googleReviewUrl ?? "",
    facebook_review_url: settings.facebookReviewUrl ?? "",
    sender_name: settings.senderName ?? "",
    reply_to_email: settings.replyToEmail ?? "",
    email_subject: settings.emailSubject,
    email_body: settings.emailBody,
    sms_body: settings.smsBody,
    reminder_days: settings.reminderDays,
    feedback_email: settings.feedbackEmail ?? "",
    reply_tone: settings.replyTone ?? "",
    reply_signoff: settings.replySignoff ?? "",
    auto_draft: settings.autoDraft,
  })
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [pending, startTransition] = useTransition()
  const set = (k: keyof SettingsInput) => (e: { target: { value: string } }) =>
    setV((s) => ({ ...s, [k]: e.target.value }))

  function save() {
    setErrors({})
    startTransition(async () => {
      const r = await saveReviewSettings(clientId, v)
      if (r.ok) return void toast.success("Settings saved")
      setErrors(r.fieldErrors ?? {})
      toast.error(r.error)
    })
  }

  const smsLength = String(v.sms_body ?? "")
    .replace("{link}", "x".repeat(40))
    .replace("{business}", businessName).length

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <fieldset disabled={!canEdit || pending} className="contents">
        <Group
          title="Where customers leave reviews"
          description="The buttons on the customer's page. Google matters most for local search."
        >
          <F
            id="google_review_url"
            label="Google review link"
            error={errors.google_review_url}
            hint="In Google Business Profile, choose “Ask for reviews” and copy the link (g.page/r/…/review)."
          >
            <Input
              id="google_review_url"
              value={v.google_review_url}
              onChange={set("google_review_url")}
              placeholder="https://g.page/r/…/review"
            />
          </F>
          <F
            id="facebook_review_url"
            label="Facebook review link (optional)"
            error={errors.facebook_review_url}
          >
            <Input
              id="facebook_review_url"
              value={v.facebook_review_url}
              onChange={set("facebook_review_url")}
              placeholder="https://www.facebook.com/…/reviews"
            />
          </F>
        </Group>

        <Group
          title="Request messages"
          description={`Placeholders: ${TEMPLATE_HELP}. The opt-out line is added for you.`}
        >
          <div className="grid gap-4 @lg:grid-cols-2">
            <F
              id="sender_name"
              label="Sender name"
              error={errors.sender_name}
              hint={`Shown as the email sender. Empty: ${businessName}.`}
            >
              <Input
                id="sender_name"
                value={v.sender_name}
                onChange={set("sender_name")}
                maxLength={80}
              />
            </F>
            <F id="reply_to_email" label="Replies go to (optional)" error={errors.reply_to_email}>
              <Input
                id="reply_to_email"
                type="email"
                value={v.reply_to_email}
                onChange={set("reply_to_email")}
              />
            </F>
          </div>
          <F id="email_subject" label="Email subject" error={errors.email_subject}>
            <Input
              id="email_subject"
              value={v.email_subject}
              onChange={set("email_subject")}
              maxLength={150}
            />
          </F>
          <F id="email_body" label="Email" error={errors.email_body}>
            <Textarea
              id="email_body"
              value={v.email_body}
              onChange={set("email_body")}
              rows={7}
              maxLength={2000}
            />
          </F>
          <F
            id="sms_body"
            label="Text message"
            error={errors.sms_body}
            hint={`About ${smsLength} characters with the link; over 160 is sent as two texts.`}
          >
            <Textarea
              id="sms_body"
              value={v.sms_body}
              onChange={set("sms_body")}
              rows={3}
              maxLength={320}
            />
          </F>
          <F
            id="reminder_days"
            label="Reminder after (days)"
            error={errors.reminder_days}
            hint="One reminder if the customer hasn't opened the link. 0 turns it off."
          >
            <Input
              id="reminder_days"
              type="number"
              min={0}
              max={14}
              value={String(v.reminder_days)}
              onChange={(e) =>
                setV((s) => ({
                  ...s,
                  reminder_days: e.target.value === "" ? 0 : Number(e.target.value),
                }))
              }
              className="w-24"
            />
          </F>
        </Group>

        <Group
          title="Private feedback"
          description="Customers who rate 1 to 3 stars can also write to the business privately. It always shows here."
        >
          <F
            id="feedback_email"
            label="Also email it to (optional)"
            error={errors.feedback_email}
            hint="Usually the owner or office manager."
          >
            <Input
              id="feedback_email"
              type="email"
              value={v.feedback_email}
              onChange={set("feedback_email")}
            />
          </F>
        </Group>

        <Group
          title="Replies"
          description="How AI drafts sound. A person always reads a draft before it's posted."
        >
          <F
            id="reply_tone"
            label="Reply style (optional)"
            error={errors.reply_tone}
            hint="For example: friendly and short, use “we”, mention our free estimates."
          >
            <Textarea
              id="reply_tone"
              value={v.reply_tone}
              onChange={set("reply_tone")}
              rows={2}
              maxLength={300}
            />
          </F>
          <F id="reply_signoff" label="Sign-off (optional)" error={errors.reply_signoff}>
            <Input
              id="reply_signoff"
              value={v.reply_signoff}
              onChange={set("reply_signoff")}
              maxLength={120}
              placeholder="— Maria and the team"
            />
          </F>
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="auto_draft"
              checked={v.auto_draft}
              onCheckedChange={(c) => setV((s) => ({ ...s, auto_draft: c === true }))}
              className="mt-0.5"
            />
            <div className="flex flex-col">
              <Label htmlFor="auto_draft" className="font-normal">
                Draft a reply for each new review
              </Label>
              <span className="text-xs text-muted-foreground">
                Uses Claude. Nothing is posted until someone on the team posts it.
              </span>
            </div>
          </div>
        </Group>

        {canEdit && (
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save settings"}
            </Button>
          </div>
        )}
      </fieldset>
    </form>
  )
}

function Group({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="@container flex max-w-[720px] flex-col gap-4">
      <div className="flex flex-col gap-0.5 border-b pb-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  )
}

function F({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

/**
 * The intake link: the business's booking or invoicing tool (Zapier, Jobber, a form) posts a
 * finished job's customer here and the request goes out by itself.
 */
export function IntakeCard({
  clientId,
  url,
  canEdit,
}: {
  clientId: string
  url: string | null
  canEdit: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState<null | "new" | "off">(null)

  function change(on: boolean, done: string) {
    setConfirm(null)
    startTransition(async () => {
      const r = await setReviewIntake(clientId, on)
      if (!r.ok) toast.error(r.error)
      else toast.success(done)
    })
  }

  async function copy() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Couldn't copy. Your browser blocked the clipboard.")
    }
  }

  return (
    <section className="flex max-w-[720px] flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold">Automatic requests</h3>
        <p className="text-sm text-muted-foreground">
          The business&apos;s booking or invoicing tool (through Zapier, for example) sends each
          finished job here as JSON with <code className="font-mono text-xs">name</code>,{" "}
          <code className="font-mono text-xs">email</code>,{" "}
          <code className="font-mono text-xs">phone</code> and an optional{" "}
          <code className="font-mono text-xs">note</code>. The same checks and limits as the
          Requests tab apply. Only the business&apos;s own customers who agreed to be contacted.
        </p>
      </div>
      {url ? (
        <>
          <div className="flex flex-col gap-2 lg:flex-row">
            <Input
              aria-label="Intake link"
              value={url}
              readOnly
              onFocus={(e) => e.currentTarget.select()}
              className="font-mono text-xs"
            />
            <Button variant="outline" onClick={copy}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          {canEdit && (
            <div className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => setConfirm("new")}
              >
                New link
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={pending}
                onClick={() => setConfirm("off")}
              >
                Turn off
              </Button>
            </div>
          )}
        </>
      ) : canEdit ? (
        <div>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => change(true, "Intake link turned on")}
          >
            {pending ? "Turning on…" : "Turn on"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Off. An account manager can turn it on.</p>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "new" ? "Make a new link?" : "Turn off the intake link?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "new"
                ? "The current link stops working at once. Put the new one in the business's tool."
                : "The business's tool can't add customers any more until it's turned on again (with a new link)."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                change(
                  confirm === "new",
                  confirm === "new" ? "New intake link made" : "Intake link turned off",
                )
              }
            >
              {confirm === "new" ? "Make a new link" : "Turn off"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
