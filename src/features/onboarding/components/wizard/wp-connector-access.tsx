"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { CircleAlert, CircleCheck, Copy, Download, ExternalLink, Plug } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { StepStatuses } from "../../constants"
import type { WpStatus } from "../../public"
import {
  getOnboardingWpStatus,
  startOnboardingWpConnect,
  type WpConnectCode,
} from "../../public-actions"
import { Field, inputClass } from "./fields"

/**
 * Website step → WordPress: install the LeadMaker Connector plugin and connect it
 * (docs/plans/wp-connector/09-onboarding.md). Three steps: download, upload in WordPress, then
 * approve the connection in the client's own wp-admin. No password is shared. While a code is
 * waiting, the status is checked every few seconds, so the step turns "Connected" by itself.
 */

const POLL_MS = 4000

const HELP: { question: string; answer: string }[] = [
  {
    question: "I don't see “Upload Plugin”",
    answer:
      "Only WordPress Administrators can add plugins. If you have a different role, or your host switched plugin uploads off, forward this page to whoever built your website, or invite us instead (below).",
  },
  {
    question: "My site is on WordPress.com",
    answer:
      "WordPress.com only allows plugins on its Business plan and higher. On another plan, invite us instead (below).",
  },
  {
    question: "I have several sites in one WordPress (multisite)",
    answer:
      "A network administrator installs the plugin once. Then open LeadMaker in the menu of the site you want to connect, and connect that site.",
  },
  {
    question: "Is this safe?",
    answer:
      "You never give us a password. You choose what the plugin lets us do, every change is listed in its activity log, and you can disconnect at any time from the LeadMaker page in WordPress.",
  },
]

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <p className="text-[15px] leading-relaxed font-medium">{title}</p>
        {children}
      </div>
    </li>
  )
}

export function WpConnectorAccess({
  token,
  wp,
  siteUrl,
  readOnly,
  onSteps,
  onConnected,
}: {
  token: string
  wp: WpStatus | null
  /** The website address typed above, used to prefill the field. */
  siteUrl: string
  readOnly: boolean
  onSteps: (s: StepStatuses) => void
  /** The site connected while this page was open. */
  onConnected?: () => void
}) {
  const [status, setStatus] = useState(wp)
  const [address, setAddress] = useState(siteUrl)
  const [edited, setEdited] = useState(false)
  const [code, setCode] = useState<WpConnectCode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const [pending, start] = useTransition()
  const stepsRef = useRef(onSteps)
  const connectedRef = useRef(onConnected)
  useEffect(() => {
    stepsRef.current = onSteps
    connectedRef.current = onConnected
  }, [onSteps, onConnected])

  const connected = status?.status === "connected"
  const shownAddress = edited ? address : siteUrl || address

  const connect = () =>
    start(async () => {
      setError(null)
      const r = await startOnboardingWpConnect(token, shownAddress)
      if (!r.ok) {
        setError(r.error)
        return
      }
      setExpired(false)
      setCode(r.data)
      if (r.data.steps) onSteps(r.data.steps)
    })

  // While a code waits for approval: ask every few seconds whether the site has connected.
  // Paused while the tab is hidden; stops when connected or when the code runs out.
  useEffect(() => {
    if (!code || connected) return
    let stopped = false
    let timer = 0
    const until = Date.parse(code.expiresAt)
    const tick = async () => {
      if (stopped) return
      if (Number.isFinite(until) && Date.now() > until) {
        setExpired(true)
        return
      }
      if (document.visibilityState === "visible") {
        const r = await getOnboardingWpStatus(token).catch(() => null)
        if (stopped) return
        if (r?.ok && r.data.wp?.status === "connected") {
          setStatus(r.data.wp)
          setCode(null)
          if (r.data.steps) stepsRef.current(r.data.steps)
          connectedRef.current?.()
          toast.success(`Connected to ${r.data.wp.site}. Thank you!`)
          return
        }
      }
      timer = window.setTimeout(tick, POLL_MS)
    }
    timer = window.setTimeout(tick, POLL_MS)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [code, connected, token])

  const copy = async () => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code.code)
      toast.success("Code copied")
    } catch {
      toast.info(`Your code is ${code.code}`)
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold tracking-tight">
          Install the LeadMaker Connector{" "}
          <span className="text-sm font-normal text-muted-foreground">
            (recommended, about 2 minutes)
          </span>
        </h3>
        <p className="text-[15px] text-muted-foreground">
          A small WordPress plugin that lets us improve your page titles and descriptions and
          publish your articles. You never share a password, you choose what it lets us do, and you
          can disconnect at any time.
        </p>
      </div>

      {status && (
        <p
          role="status"
          className={
            connected
              ? "flex items-start gap-2 rounded-md bg-success-soft p-3 text-[15px]"
              : "flex items-start gap-2 rounded-md bg-warning-soft p-3 text-[15px]"
          }
        >
          {connected ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          )}
          <span>
            <strong className="font-medium">{status.site}</strong>{" "}
            {connected
              ? "is connected. You're all set for this step."
              : "was connected, but we can't reach the plugin right now. Check that the LeadMaker Connector is still active in WordPress, or connect again below."}
          </span>
        </p>
      )}

      {!readOnly && !connected && (
        <ol className="flex flex-col gap-5">
          <Step n={1} title="Download the plugin">
            <div>
              <Button asChild variant="outline" className="min-h-11">
                <a href="/downloads/leadmaker-connector.zip" download>
                  <Download />
                  Download leadmaker-connector.zip
                </a>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Keep the file as it is (a .zip). You don&apos;t need to open it.
            </p>
          </Step>

          <Step n={2} title="Install it in WordPress">
            <p className="text-[15px] leading-relaxed text-muted-foreground">
              In your WordPress dashboard go to{" "}
              <strong className="font-medium text-foreground">
                Plugins → Add New Plugin → Upload Plugin
              </strong>
              , choose the file, click{" "}
              <strong className="font-medium text-foreground">Install Now</strong>, then{" "}
              <strong className="font-medium text-foreground">Activate Plugin</strong>.
            </p>
          </Step>

          <Step n={3} title="Connect your site">
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                connect()
              }}
            >
              <Field id="wp-site" label="Your website address" error={error ?? undefined}>
                <Input
                  id="wp-site"
                  value={shownAddress}
                  inputMode="url"
                  autoComplete="url"
                  placeholder="example.com"
                  onChange={(e) => {
                    setEdited(true)
                    setAddress(e.target.value)
                  }}
                  className={inputClass}
                  required
                />
              </Field>
              <div>
                <Button type="submit" className="min-h-11" disabled={pending}>
                  <Plug />
                  {pending ? "One moment…" : code ? "Make a new code" : "Connect my WordPress"}
                </Button>
              </div>
            </form>

            {code && (
              <div className="flex flex-col gap-3 rounded-md border bg-background p-4">
                {expired ? (
                  <p className="text-[15px]">
                    This code has run out. Click{" "}
                    <strong className="font-medium">Make a new code</strong> to try again.
                  </p>
                ) : (
                  <>
                    <p className="text-[15px] leading-relaxed">
                      Open your WordPress, log in if it asks, and click{" "}
                      <strong className="font-medium">Approve</strong>.
                    </p>
                    <div>
                      <Button asChild className="min-h-11">
                        <a href={code.approveUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink />
                          Open {code.site.replace(/^https?:\/\//, "")} to approve
                        </a>
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <span>
                        Or in WordPress open <strong className="font-medium">LeadMaker</strong> in
                        the left menu and paste this code:
                      </span>
                      <code className="rounded bg-muted px-2 py-1 font-mono text-[15px] text-foreground">
                        {code.code}
                      </code>
                      <Button type="button" variant="ghost" size="sm" onClick={copy}>
                        <Copy />
                        Copy
                      </Button>
                    </div>
                    <p role="status" className="text-sm text-muted-foreground">
                      Waiting for your site… This page updates by itself once you click Approve. The
                      code works for 30 minutes.
                    </p>
                  </>
                )}
              </div>
            )}
          </Step>
        </ol>
      )}

      {!readOnly && !connected && (
        <div className="flex flex-col gap-1">
          {HELP.map((h) => (
            <details key={h.question} className="group rounded-md px-1 text-[15px]">
              <summary className="cursor-pointer py-1.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                {h.question}
              </summary>
              <p className="pb-2 leading-relaxed text-muted-foreground">{h.answer}</p>
            </details>
          ))}
          <a
            href="/connector"
            target="_blank"
            rel="noopener noreferrer"
            className="px-1 py-1.5 text-[15px] text-brand underline-offset-4 hover:underline"
          >
            Full guide: install, what we can change, and firewalls
          </a>
        </div>
      )}
    </section>
  )
}
