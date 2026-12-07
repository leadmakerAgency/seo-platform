import "server-only"

import type { Db } from "@/features/connections/sync"
import { hasReviewEmail, hasReviewSms } from "@/lib/env.server"
import { MessagingError, sendEmail } from "@/lib/messaging/email"
import { SMS_STOPPED, SmsError, sendSms } from "@/lib/messaging/sms"
import type { Json } from "@/lib/supabase/database.types"
import { firstName, quietHoursDefer, reviewEmail, reviewSms } from "./templates"

/**
 * The review request queue (docs/plans/reviews/01-overview.md). Requests are claimed in the
 * database (review_claim_sends / review_claim_reminders: one sender per request), sent through
 * SendGrid (email) and Twilio (text), and the outcome is stored with review_store_send, which decides retries,
 * failures, the reminder date and the work item. Texts wait for 8:00–21:00 in the client's time
 * zone. A stopped address is never contacted.
 */

type Claimed = {
  kind: "request" | "reminder"
  id: string
  client_id: string
  token: string
  link_base: string
  customer_name: string
  email: string | null
  phone: string | null
  channels: string[]
  attempts: number
  email_sent: boolean
  sms_sent: boolean
  business: string
  sender_name: string
  reply_to: string | null
  email_subject: string
  email_body: string
  sms_body: string
  timezone: string
  stopped: boolean
}

export function reviewPageUrl(linkBase: string, token: string) {
  return `${linkBase.replace(/\/+$/, "")}/r/${token}`
}

/** What the sender can use right now. */
export function sendingChannels() {
  return { email: hasReviewEmail(), sms: hasReviewSms() }
}

async function sendOne(db: Db, r: Claimed, now: Date) {
  const link = reviewPageUrl(r.link_base, r.token)
  const values = { firstName: firstName(r.customer_name), business: r.business, link }
  const out: {
    kind: string
    email_id?: string
    sms_id?: string
    error?: string
    permanent?: boolean
    defer_until?: string
    stop_address?: string
  } = {
    kind: r.kind,
  }
  const errors: string[] = []
  let permanent = true

  if (r.stopped) {
    await db.rpc("review_store_send", {
      p_id: r.id,
      p: { kind: r.kind, error: "The customer asked not to be contacted.", permanent: true },
    })
    return "stopped"
  }

  const reminder = r.kind === "reminder"
  const wantEmail = r.channels.includes("email") && r.email && (reminder || !r.email_sent)
  const wantSms = r.channels.includes("sms") && r.phone && (reminder || !r.sms_sent)

  if (wantEmail) {
    if (!hasReviewEmail()) {
      errors.push("Email isn't set up (SENDGRID_API_KEY, REVIEWS_EMAIL_FROM).")
      permanent = false
    } else {
      try {
        const { text, html } = reviewEmail(r.email_body, values, `${link}/stop`)
        const subject =
          (reminder ? "Reminder: " : "") +
          r.email_subject
            .replace(/\{first_name\}/g, values.firstName)
            .replace(/\{business\}/g, r.business)
        const sent = await sendEmail({
          fromName: r.sender_name,
          to: r.email!,
          replyTo: r.reply_to,
          subject,
          text,
          html,
          ref: `lm-review-${r.id}-${r.kind}`,
          unsubscribeUrl: `${link}/stop`,
        })
        out.email_id = sent.id
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
        if (!(error instanceof MessagingError && error.permanent)) permanent = false
      }
    }
  }

  if (wantSms) {
    const defer = quietHoursDefer(now, r.timezone)
    if (!hasReviewSms()) {
      errors.push("Texts aren't set up (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM).")
      permanent = false
    } else if (defer && !reminder) {
      out.defer_until = defer.toISOString()
    } else if (defer && reminder) {
      // A reminder in quiet hours: the email (if any) is enough; skip the text.
    } else {
      try {
        const sent = await sendSms(r.phone!, reviewSms(r.sms_body, values))
        out.sms_id = sent.sid
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
        if (error instanceof SmsError && error.twilioCode === SMS_STOPPED)
          out.stop_address = r.phone!
        if (!(error instanceof MessagingError && error.permanent)) permanent = false
      }
    }
  }

  if (errors.length) out.error = errors.join(" ").slice(0, 1000)
  if (errors.length && !out.email_id && !out.sms_id) out.permanent = permanent
  const { error } = await db.rpc("review_store_send", { p_id: r.id, p: out as Json })
  if (error) console.error("[reviews] couldn't store a send", r.id, error.message)
  return out.email_id || out.sms_id ? "sent" : out.defer_until ? "deferred" : "failed"
}

export type SendTotals = {
  sent: number
  deferred: number
  failed: number
  reminders: number
  feedbackEmails: number
}

/** Sends claimed rows one by one within the time budget. */
async function sendRows(db: Db, rows: Claimed[], deadline: number, totals: SendTotals) {
  const now = new Date()
  for (const r of rows) {
    if (Date.now() > deadline) {
      // Out of time: give the rest back (the claim expires after 10 minutes anyway).
      if (r.kind === "request")
        await db
          .from("review_requests")
          .update({ claimed_at: null })
          .eq("id", r.id)
          .eq("status", "queued")
      continue
    }
    try {
      const result = await sendOne(db, r, now)
      if (r.kind === "reminder") totals.reminders += result === "sent" ? 1 : 0
      else if (result === "sent") totals.sent++
      else if (result === "deferred") totals.deferred++
      else totals.failed++
    } catch (error) {
      totals.failed++
      console.error("[reviews] send failed", r.id, error)
    }
  }
}

/**
 * Sends due requests (or exactly `ids`, right after the team added them), then due reminders and
 * private-feedback emails to owners. `budgetMs` keeps a cron run short.
 */
export async function runReviewQueue(
  db: Db,
  opts: { budgetMs: number; ids?: string[]; reminders?: boolean },
): Promise<SendTotals> {
  const deadline = Date.now() + opts.budgetMs
  const totals: SendTotals = { sent: 0, deferred: 0, failed: 0, reminders: 0, feedbackEmails: 0 }

  const { data: claimed } = await db.rpc("review_claim_sends", {
    p_limit: opts.ids ? Math.min(opts.ids.length, 200) : 50,
    ...(opts.ids ? { p_ids: opts.ids } : {}),
  })
  await sendRows(db, (claimed ?? []) as unknown as Claimed[], deadline, totals)

  if (opts.reminders !== false && Date.now() < deadline - 5_000) {
    const { data: due } = await db.rpc("review_claim_reminders", { p_limit: 50 })
    await sendRows(db, (due ?? []) as unknown as Claimed[], deadline, totals)
  }
  if (opts.reminders !== false && Date.now() < deadline - 5_000) {
    totals.feedbackEmails = await sendFeedbackEmails(db)
  }
  return totals
}

type FeedbackMail = {
  id: string
  to: string
  business: string
  customer_name: string
  email: string | null
  phone: string | null
  rating: number | null
  feedback: string | null
  contact_ok: boolean | null
  job_note: string | null
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** Private feedback, emailed to the business owner when Settings has an address. */
async function sendFeedbackEmails(db: Db): Promise<number> {
  if (!hasReviewEmail()) return 0
  const { data } = await db.rpc("review_claim_feedback_emails", { p_limit: 20 })
  let sent = 0
  for (const f of (data ?? []) as unknown as FeedbackMail[]) {
    const lines = [
      `${f.customer_name} rated ${f.business} ${f.rating ?? "?"} out of 5 and left this private feedback:`,
      "",
      f.feedback ?? "",
      "",
      f.contact_ok
        ? "They're happy to be contacted:"
        : "They didn't ask to be contacted, but here is how to reach them:",
      [f.email, f.phone].filter(Boolean).join(" · ") || "(no contact details)",
      f.job_note ? `Job: ${f.job_note}` : "",
      "",
      "Sent by LeadMaker. This feedback is private: it isn't posted anywhere.",
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "")
    try {
      await sendEmail({
        fromName: "LeadMaker",
        to: f.to,
        replyTo: f.email,
        subject: `Private feedback from ${firstName(f.customer_name)} (${f.rating ?? "?"} stars)`,
        text: lines.join("\n"),
        html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d1b2c">${lines
          .map((l) => `<p style="margin:0 0 8px">${escapeHtml(l).replace(/\n/g, "<br>")}</p>`)
          .join("")}</div>`,
        ref: `lm-review-feedback-${f.id}`,
      })
      sent++
    } catch (error) {
      console.error(
        "[reviews] feedback email failed",
        f.id,
        error instanceof Error ? error.message : error,
      )
      // Let the next run try again.
      await db.from("review_requests").update({ feedback_emailed_at: null }).eq("id", f.id)
    }
  }
  return sent
}
