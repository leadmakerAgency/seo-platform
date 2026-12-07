"use client"

import { useState, useTransition } from "react"

import { ArrowUpRight, Star } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import {
  rateExperience,
  sendPrivateFeedback,
  stopRequests,
  type ReviewPageData,
} from "../page-actions"

const WORDS = ["", "Poor", "Not great", "Okay", "Good", "Excellent"]

/**
 * What the customer sees. Every rating gets the public review buttons (no review gating:
 * Google's policy and the FTC rule); 1 to 3 stars can also write to the business privately.
 */
export function CustomerReviewPage({ token, initial }: { token: string; initial: ReviewPageData }) {
  const [data, setData] = useState(initial)
  const [hover, setHover] = useState<number | null>(null)
  const [feedback, setFeedback] = useState("")
  const [contactOk, setContactOk] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function run(
    fn: () => Promise<{ ok: true; data: ReviewPageData } | { ok: false; error: string }>,
  ) {
    setError(null)
    startTransition(async () => {
      const r = await fn()
      if (r.ok) setData(r.data)
      else setError(r.error)
    })
  }

  const rating = data.rating
  const shown = hover ?? rating ?? 0
  const low = rating != null && rating <= 3

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">
          Hi {data.first_name}, how was your experience with {data.business}?
        </h1>
        <p className="text-[15px] text-muted-foreground">Tap a star. It takes a few seconds.</p>
      </div>

      <div className="flex flex-col gap-2">
        <div
          role="radiogroup"
          aria-label="Your rating"
          className="flex gap-1"
          onMouseLeave={() => setHover(null)}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}: ${WORDS[n]}`}
              disabled={pending}
              onMouseEnter={() => setHover(n)}
              onFocus={() => setHover(n)}
              onBlur={() => setHover(null)}
              onClick={() => run(() => rateExperience(token, n))}
              className="flex size-12 items-center justify-center rounded-lg transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Star
                aria-hidden
                className={cn("size-9", n <= shown ? "text-primary" : "text-border")}
              />
            </button>
          ))}
        </div>
        <p className="h-5 text-sm text-muted-foreground" aria-live="polite">
          {shown ? WORDS[shown] : ""}
        </p>
      </div>

      {rating != null && (
        <div className="flex flex-col gap-6">
          {low && !data.feedback_sent && (
            <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
              <div className="flex flex-col gap-1">
                <h2 className="text-[15px] font-semibold">
                  We&apos;re sorry it wasn&apos;t better
                </h2>
                <p className="text-[15px] text-muted-foreground">
                  Tell {data.business} what went wrong. This goes straight to them and isn&apos;t
                  posted anywhere.
                </p>
              </div>
              <Textarea
                aria-label="What went wrong"
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                rows={5}
                maxLength={5000}
                className="text-base"
              />
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id="contact-ok"
                  checked={contactOk}
                  onCheckedChange={(v) => setContactOk(v === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="contact-ok" className="text-[15px] font-normal">
                  {data.business} can contact me about this
                </Label>
              </div>
              <div>
                <Button
                  size="lg"
                  className="h-11 px-5 text-[15px]"
                  disabled={pending || feedback.trim().length < 2}
                  onClick={() => run(() => sendPrivateFeedback(token, feedback, contactOk))}
                >
                  {pending ? "Sending…" : `Send to ${data.business}`}
                </Button>
              </div>
            </section>
          )}

          {data.feedback_sent && (
            <p className="rounded-lg bg-success-soft px-4 py-3 text-[15px] text-success">
              Thank you. {data.business} got your message.
            </p>
          )}

          {(data.google || data.facebook) && (
            <section className="flex flex-col gap-3">
              <p className="text-[15px]">
                {low
                  ? `You can also leave a public review for ${data.business}:`
                  : `Thank you! Would you share that in a review? It really helps ${data.business}.`}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                {data.google && (
                  <Button
                    asChild
                    size="lg"
                    variant={low ? "outline" : "default"}
                    className="h-11 px-5 text-[15px]"
                  >
                    <a href={`/r/${token}/go?to=google`} rel="noreferrer">
                      Review on Google
                      <ArrowUpRight />
                    </a>
                  </Button>
                )}
                {data.facebook && (
                  <Button asChild size="lg" variant="outline" className="h-11 px-5 text-[15px]">
                    <a href={`/r/${token}/go?to=facebook`} rel="noreferrer">
                      Review on Facebook
                      <ArrowUpRight />
                    </a>
                  </Button>
                )}
              </div>
            </section>
          )}

          {!data.google && !data.facebook && !low && (
            <p className="text-[15px]">Thank you! {data.business} appreciates it.</p>
          )}
        </div>
      )}

      {error && <p className="text-[15px] text-danger">{error}</p>}

      {data.can_stop && (
        <footer className="border-t pt-4 text-sm text-muted-foreground">
          {data.stopped ? (
            <span>You won&apos;t get more review requests from {data.business}.</span>
          ) : (
            <button
              type="button"
              className="underline-offset-4 hover:underline"
              disabled={pending}
              onClick={() => run(() => stopRequests(token))}
            >
              Don&apos;t send me these requests
            </button>
          )}
        </footer>
      )}
    </div>
  )
}

/** The "stop" page from the email footer: a button, so link scanners can't opt people out. */
export function StopPage({ token, initial }: { token: string; initial: ReviewPageData }) {
  const [data, setData] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  if (data.stopped) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          You&apos;re unsubscribed
        </h1>
        <p className="text-[15px] text-muted-foreground">
          You won&apos;t get more review requests from {data.business}.
        </p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Stop review requests from {data.business}?
        </h1>
        <p className="text-[15px] text-muted-foreground">
          You won&apos;t get these emails or texts from them again.
        </p>
      </div>
      <div>
        <Button
          size="lg"
          className="h-11 px-5 text-[15px]"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await stopRequests(token)
              if (r.ok) setData(r.data)
              else setError(r.error)
            })
          }
        >
          {pending ? "Saving…" : "Stop sending me these"}
        </Button>
      </div>
      {error && <p className="text-[15px] text-danger">{error}</p>}
    </div>
  )
}
