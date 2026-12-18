import "server-only"

import { getReportEmailConfig, getReviewEmailConfig } from "@/lib/env.server"

/**
 * Email through Twilio SendGrid's v3 Mail Send API (docs/plans/reviews/00-research.md):
 * `POST /v3/mail/send`, bearer API key, 202 Accepted with the id in `X-Message-Id`.
 * SendGrid has no idempotency key, so the queue's claim (one sender per request) is what keeps
 * a message from going out twice; this function never retries by itself.
 */

const TIMEOUT_MS = 15_000

export class MessagingError extends Error {
  readonly permanent: boolean
  readonly code: string | null

  constructor(
    message: string,
    /** Retrying won't help (a bad address, a stopped number, a malformed message). */
    permanent: boolean,
    code: string | null = null,
  ) {
    super(message)
    this.permanent = permanent
    this.code = code
    this.name = "MessagingError"
  }
}

export type EmailAttachment = {
  filename: string
  /** The file's bytes, base64. SendGrid takes up to 30 MB per message in all. */
  content: string
  type: string
}

export type EmailMessage = {
  /** Display name, e.g. the business name. */
  fromName: string
  /** One address, or several (a monthly report goes to up to 5). */
  to: string | string[]
  cc?: string[]
  attachments?: EmailAttachment[]
  /** Which verified sender it goes from: review requests (default) or monthly reports. */
  sender?: "reviews" | "reports"
  replyTo?: string | null
  subject: string
  text: string
  html: string
  /** Our reference (e.g. "lm-review-<id>-request"), kept on the message as a custom arg. */
  ref: string
  /** The "don't send me these" page, also offered to mail apps as List-Unsubscribe. */
  unsubscribeUrl?: string | null
}

/** A display name without characters that could break the From header. */
function safeName(name: string) {
  return (
    name
      .replace(/["<>\r\n\\]/g, "")
      .trim()
      .slice(0, 80) || "LeadMaker"
  )
}

type SendGridError = { errors?: { message?: string; field?: string | null }[] }

export async function sendEmail(message: EmailMessage): Promise<{ id: string }> {
  const { apiKey, from, apiBase } =
    message.sender === "reports" ? getReportEmailConfig() : getReviewEmailConfig()
  const to = [...new Set((Array.isArray(message.to) ? message.to : [message.to]).map((e) => e.toLowerCase()))]
  // SendGrid refuses an address that is in both To and Cc.
  const cc = [...new Set((message.cc ?? []).map((e) => e.toLowerCase()))].filter((e) => !to.includes(e))
  const body = {
    personalizations: [
      { to: to.map((email) => ({ email })), ...(cc.length ? { cc: cc.map((email) => ({ email })) } : {}) },
    ],
    from: { email: from, name: safeName(message.fromName) },
    ...(message.replyTo ? { reply_to: { email: message.replyTo } } : {}),
    subject: message.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
    // text/plain first, then text/html (SendGrid's order).
    content: [
      { type: "text/plain", value: message.text },
      { type: "text/html", value: message.html },
    ],
    ...(message.unsubscribeUrl && /^https?:\/\/\S+$/.test(message.unsubscribeUrl)
      ? { headers: { "List-Unsubscribe": `<${message.unsubscribeUrl}>` } }
      : {}),
    ...(message.attachments?.length
      ? {
          attachments: message.attachments.map((a) => ({
            content: a.content,
            filename: a.filename.replace(/["\r\n\\/]/g, "").slice(0, 120),
            type: a.type,
            disposition: "attachment",
          })),
        }
      : {}),
    custom_args: { lm_ref: message.ref.slice(0, 200) },
    // The links carry the customer's private token: SendGrid must not rewrite or track them.
    tracking_settings: {
      click_tracking: { enable: false, enable_text: false },
      open_tracking: { enable: false },
      subscription_tracking: { enable: false },
    },
  }

  let response: Response
  try {
    response = await fetch(`${apiBase}/v3/mail/send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    })
  } catch (error) {
    throw new MessagingError(
      `SendGrid didn't answer: ${error instanceof Error ? error.message : String(error)}`,
      false,
    )
  }

  if (response.status === 202 || response.ok) {
    // The id isn't needed to send; it ties the message to SendGrid's Activity feed.
    return { id: response.headers.get("x-message-id") ?? `sendgrid-${response.status}` }
  }

  const json = (await response.json().catch(() => null)) as SendGridError | null
  const detail =
    json?.errors
      ?.map((e) => [e.message, e.field ? `(${e.field})` : ""].filter(Boolean).join(" "))
      .join("; ") || `HTTP ${response.status}`
  const status = response.status
  let hint = ""
  if (status === 401) hint = " SENDGRID_API_KEY was rejected."
  if (status === 403)
    hint =
      ` Check that ${message.sender === "reports" ? "REPORTS_EMAIL_FROM (or REVIEWS_EMAIL_FROM)" : "REVIEWS_EMAIL_FROM"} is a verified sender in SendGrid and the key can send mail.`
  // 400 and 413: the message itself is wrong, so retrying can't help. 401/403 are setup problems
  // an admin can fix, 429 and 5xx are temporary: those are retried by the queue.
  const permanent = status === 400 || status === 413
  throw new MessagingError(
    `Email not sent: ${detail}.${hint}`.slice(0, 500),
    permanent,
    String(status),
  )
}
