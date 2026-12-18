import "server-only"

import { getReviewSmsConfig } from "@/lib/env.server"
import { MessagingError } from "./email"

/**
 * Text messages through Twilio's Messages API (docs/plans/reviews/00-research.md). US numbers
 * need an approved A2P 10DLC campaign on the Twilio side. Twilio handles STOP/HELP replies; a
 * number that opted out answers with error 21610, which the queue turns into a stop.
 */

const TIMEOUT_MS = 15_000

/** Twilio errors that won't change on retry: invalid "To", opted out, unreachable, blocked. */
const PERMANENT = new Set([
  21211, 21212, 21214, 21265, 21408, 21610, 21612, 21614, 21606, 30003, 30005, 30006, 30007,
])

export const SMS_STOPPED = 21610

export class SmsError extends MessagingError {
  readonly twilioCode: number | null

  constructor(
    message: string,
    permanent: boolean,
    twilioCode: number | null,
  ) {
    super(message, permanent, twilioCode ? String(twilioCode) : null)
    this.twilioCode = twilioCode
    this.name = "SmsError"
  }
}

export async function sendSms(to: string, body: string): Promise<{ sid: string }> {
  const { accountSid, authToken, from } = getReviewSmsConfig()
  const form = new URLSearchParams({ To: to, Body: body.slice(0, 1600) })
  if (/^MG[0-9a-f]{32}$/i.test(from)) form.set("MessagingServiceSid", from)
  else form.set("From", from)

  let response: Response
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      },
    )
  } catch (error) {
    throw new SmsError(
      `Text service didn't answer: ${error instanceof Error ? error.message : String(error)}`,
      false,
      null,
    )
  }

  const json = (await response.json().catch(() => null)) as {
    sid?: string
    code?: number
    message?: string
  } | null
  if (response.ok && json?.sid) return { sid: json.sid }
  const code = typeof json?.code === "number" ? json.code : null
  const permanent =
    (code !== null && PERMANENT.has(code)) || response.status === 401 || response.status === 403
  throw new SmsError(
    `Text not sent: ${json?.message ?? `HTTP ${response.status}`}`.slice(0, 500),
    permanent,
    code,
  )
}
