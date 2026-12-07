import "server-only"

import { getReviewEmailConfig } from "@/lib/env.server"

/**
 * Email through Resend (docs/plans/reviews/00-research.md). One JSON POST; the Idempotency-Key
 * makes a retry within 24 hours return the first answer instead of sending twice. Never retried
 * automatically here: the queue decides.
 */

const TIMEOUT_MS = 15_000

export class MessagingError extends Error {
  constructor(
    message: string,
    /** Retrying won't help (a bad address, a stopped number, a rejected key). */
    readonly permanent: boolean,
    readonly code: string | null = null,
  ) {
    super(message)
    this.name = "MessagingError"
  }
}

export type EmailMessage = {
  /** Display name, e.g. the business name. */
  fromName: string
  to: string
  replyTo?: string | null
  subject: string
  text: string
  html: string
  idempotencyKey: string
}

/** A display name that can't break the From header. */
function safeName(name: string) {
  return (
    name
      .replace(/["<>\r\n\\]/g, "")
      .trim()
      .slice(0, 80) || "LeadMaker"
  )
}

export async function sendEmail(message: EmailMessage): Promise<{ id: string }> {
  const { apiKey, from } = getReviewEmailConfig()
  let response: Response
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({
        from: `"${safeName(message.fromName)}" <${from}>`,
        to: [message.to],
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
        subject: message.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    })
  } catch (error) {
    throw new MessagingError(
      `Email service didn't answer: ${error instanceof Error ? error.message : String(error)}`,
      false,
    )
  }

  const body = (await response.json().catch(() => null)) as {
    id?: string
    message?: string
    name?: string
  } | null
  if (response.ok && body?.id) return { id: body.id }
  const detail = body?.message ?? `HTTP ${response.status}`
  // 4xx other than rate limits won't get better by retrying (bad address, unverified domain, bad key).
  const permanent =
    response.status >= 400 &&
    response.status < 500 &&
    response.status !== 429 &&
    response.status !== 409
  throw new MessagingError(
    `Email not sent: ${detail}`.slice(0, 500),
    permanent,
    body?.name ?? String(response.status),
  )
}
