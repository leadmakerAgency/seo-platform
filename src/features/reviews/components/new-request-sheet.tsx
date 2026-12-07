"use client"

import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { Check, Copy, Upload } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { createReviewRequests, type CreateResult } from "../actions"
import { SKIP_REASON } from "../constants"
import type { Channel } from "../schemas"
import { customersFromCsv, normalizeEmail, normalizePhone, type CustomerRow } from "../templates"

type Mode = "one" | "csv"

/** "Ask for reviews": one customer or a CSV, how to send it, and the consent tick. */
export function NewRequestSheet({
  clientId,
  clientName,
  country,
  available,
  hasReviewLink,
  trigger,
}: {
  clientId: string
  clientName: string
  country: string
  available: { email: boolean; sms: boolean }
  hasReviewLink: boolean
  trigger: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>("one")
  const [one, setOne] = useState({ name: "", email: "", phone: "", note: "" })
  const [csv, setCsv] = useState<{
    file: string
    rows: CustomerRow[]
    error: string | null
  } | null>(null)
  const [channels, setChannels] = useState<Channel[]>(() => [
    ...(available.email ? ["email" as const] : []),
    ...(available.sms ? ["sms" as const] : []),
  ])
  const [consent, setConsent] = useState(false)
  const [result, setResult] = useState<CreateResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function reset() {
    setOne({ name: "", email: "", phone: "", note: "" })
    setCsv(null)
    setConsent(false)
    setResult(null)
    setError(null)
  }

  async function readFile(file: File | undefined) {
    if (!file) return setCsv(null)
    if (file.size > 2_000_000)
      return setCsv({
        file: file.name,
        rows: [],
        error: "The file is over 2 MB. Split it into smaller lists.",
      })
    const text = await file.text()
    const parsed = customersFromCsv(text, country)
    setCsv({ file: file.name, ...parsed })
  }

  const rows: CustomerRow[] =
    mode === "one"
      ? [
          {
            name: one.name.trim(),
            email: one.email.trim() || null,
            phone: one.phone.trim() || null,
            note: one.note.trim() || null,
          },
        ]
      : (csv?.rows ?? [])
  const linkOnly = channels.length === 0
  const ready =
    consent &&
    rows.length > 0 &&
    (mode === "one" ? rows[0].name.length > 0 : !csv?.error) &&
    !pending

  function toggle(c: Channel, on: boolean) {
    setChannels((list) => (on ? [...new Set([...list, c])] : list.filter((x) => x !== c)))
  }

  function submit() {
    setError(null)
    startTransition(async () => {
      const r = await createReviewRequests(clientId, {
        rows,
        channels,
        source: mode === "one" ? "manual" : "csv",
        consent: consent as true,
      })
      if (!r.ok) return setError(r.error)
      setResult(r.data)
      if (r.data.created)
        toast.success(r.data.created === 1 ? "Request added" : `${r.data.created} requests added`)
    })
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        setOpen(v)
        if (!v) reset()
      }}
    >
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-[520px]">
        <SheetHeader className="border-b">
          <SheetTitle>Ask for reviews</SheetTitle>
          <SheetDescription>
            {clientName}&apos;s customers get a short message with a link. Everyone can leave a
            public review; unhappy customers can also tell the business privately.
          </SheetDescription>
        </SheetHeader>

        {result ? (
          <ResultView result={result} linkOnly={linkOnly} onMore={reset} />
        ) : (
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
            {!hasReviewLink && (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm">
                Add the Google review link in Settings first, or customers will have nowhere to
                leave a public review.
              </p>
            )}

            <div
              className="flex w-fit rounded-lg border bg-card p-0.5"
              role="tablist"
              aria-label="Who to ask"
            >
              {(
                [
                  ["one", "One customer"],
                  ["csv", "Upload a list"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "h-7 rounded-md px-3 text-sm transition-colors",
                    mode === m
                      ? "bg-foreground text-background dark:bg-muted dark:text-foreground dark:ring-1 dark:ring-input"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {mode === "one" ? (
              <div className="flex flex-col gap-4">
                <Field id="rq-name" label="Name">
                  <Input
                    id="rq-name"
                    value={one.name}
                    maxLength={120}
                    autoComplete="off"
                    onChange={(e) => setOne({ ...one, name: e.target.value })}
                  />
                </Field>
                <Field
                  id="rq-email"
                  label="Email"
                  hint={
                    one.email && !normalizeEmail(one.email)
                      ? "This doesn't look like an email address."
                      : undefined
                  }
                >
                  <Input
                    id="rq-email"
                    type="email"
                    value={one.email}
                    maxLength={254}
                    autoComplete="off"
                    onChange={(e) => setOne({ ...one, email: e.target.value })}
                  />
                </Field>
                <Field
                  id="rq-phone"
                  label="Mobile number"
                  hint={
                    one.phone && !normalizePhone(one.phone, country)
                      ? country === "US" || country === "CA"
                        ? "Use 10 digits, or start with + and the country code."
                        : "Start with + and the country code."
                      : undefined
                  }
                >
                  <Input
                    id="rq-phone"
                    type="tel"
                    value={one.phone}
                    maxLength={40}
                    autoComplete="off"
                    onChange={(e) => setOne({ ...one, phone: e.target.value })}
                  />
                </Field>
                <Field id="rq-note" label="Job (optional, only the team sees it)">
                  <Input
                    id="rq-note"
                    value={one.note}
                    maxLength={300}
                    autoComplete="off"
                    onChange={(e) => setOne({ ...one, note: e.target.value })}
                  />
                </Field>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <label
                  htmlFor="rq-file"
                  className="flex cursor-pointer flex-col items-start gap-1 rounded-lg border border-dashed px-4 py-4 text-sm hover:bg-muted/60"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Upload className="size-4" aria-hidden />
                    {csv ? csv.file : "Choose a CSV file"}
                  </span>
                  <span className="text-muted-foreground">
                    Columns: Name (or First and Last name), Email, Phone, and an optional Note. Up
                    to 500 rows.
                  </span>
                  <input
                    id="rq-file"
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => readFile(e.target.files?.[0])}
                  />
                </label>
                {csv?.error && <p className="text-sm text-danger">{csv.error}</p>}
                {csv && !csv.error && <CsvPreview rows={csv.rows} country={country} />}
              </div>
            )}

            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-1 text-sm font-medium">How to send it</legend>
              <ChannelBox
                id="ch-email"
                label="Email"
                checked={channels.includes("email")}
                disabled={!available.email}
                note={available.email ? undefined : "Email isn't set up on the server yet."}
                onChange={(v) => toggle("email", v)}
              />
              <ChannelBox
                id="ch-sms"
                label="Text message"
                checked={channels.includes("sms")}
                disabled={!available.sms}
                note={
                  available.sms
                    ? "Texts wait for 8:00 to 21:00 in the client's time zone."
                    : "Texts aren't set up on the server yet."
                }
                onChange={(v) => toggle("sms", v)}
              />
              <p className="text-xs text-muted-foreground">
                {linkOnly
                  ? "Nothing is sent: you get the link to share yourself (by text from the business's phone, for example)."
                  : "Each customer gets it once, by the ways ticked that we have details for, plus one reminder if they don't open it."}
              </p>
            </fieldset>

            <div className="flex items-start gap-2.5 rounded-lg border bg-card p-3">
              <Checkbox
                id="rq-consent"
                checked={consent}
                onCheckedChange={(v) => setConsent(v === true)}
                className="mt-0.5"
              />
              <Label htmlFor="rq-consent" className="text-sm leading-snug font-normal">
                {mode === "one"
                  ? "This person is a real customer"
                  : "These people are real customers"}{" "}
                of {clientName} who gave their contact details and agreed to hear from the business.
                No reviews are being bought or rewarded.
              </Label>
            </div>

            {error && <p className="text-sm text-danger">{error}</p>}
          </div>
        )}

        {!result && (
          <SheetFooter className="border-t">
            <Button disabled={!ready} onClick={submit}>
              {pending
                ? "Adding…"
                : linkOnly
                  ? rows.length > 1
                    ? `Make ${rows.length} links`
                    : "Make the link"
                  : rows.length > 1
                    ? `Send ${rows.length} requests`
                    : "Send request"}
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-danger">{hint}</p>}
    </div>
  )
}

function ChannelBox({
  id,
  label,
  checked,
  disabled,
  note,
  onChange,
}: {
  id: string
  label: string
  checked: boolean
  disabled: boolean
  note?: string
  onChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox
        id={id}
        checked={checked && !disabled}
        disabled={disabled}
        onCheckedChange={(v) => onChange(v === true)}
        className="mt-0.5"
      />
      <div className="flex flex-col">
        <Label
          htmlFor={id}
          className={cn("text-sm font-normal", disabled && "text-muted-foreground")}
        >
          {label}
        </Label>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
    </div>
  )
}

function CsvPreview({ rows, country }: { rows: CustomerRow[]; country: string }) {
  const bad = rows.filter(
    (r) =>
      !r.name ||
      (r.email && !normalizeEmail(r.email)) ||
      (r.phone && !normalizePhone(r.phone, country)) ||
      (!r.email && !r.phone),
  ).length
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        {rows.length} {rows.length === 1 ? "customer" : "customers"} found
        {bad > 0 && (
          <span className="text-warning">
            , {bad} with a missing or odd detail (they&apos;ll be listed as skipped)
          </span>
        )}
        .
      </p>
      <div className="overflow-hidden rounded-lg border bg-card text-xs">
        <table className="w-full">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th className="px-3 py-1.5 text-left font-medium">Name</th>
              <th className="px-3 py-1.5 text-left font-medium">Email</th>
              <th className="px-3 py-1.5 text-left font-medium">Phone</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.slice(0, 5).map((r, i) => (
              <tr key={i}>
                <td className="max-w-[140px] truncate px-3 py-1.5">
                  {r.name || <span className="text-danger">missing</span>}
                </td>
                <td
                  className={cn(
                    "max-w-[160px] truncate px-3 py-1.5",
                    r.email && !normalizeEmail(r.email) && "text-danger",
                  )}
                >
                  {r.email ?? "—"}
                </td>
                <td
                  className={cn(
                    "px-3 py-1.5 whitespace-nowrap",
                    r.phone && !normalizePhone(r.phone, country) && "text-danger",
                  )}
                >
                  {r.phone ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 5 && (
        <p className="text-xs text-muted-foreground">and {rows.length - 5} more</p>
      )}
    </div>
  )
}

function ResultView({
  result,
  linkOnly,
  onMore,
}: {
  result: CreateResult
  linkOnly: boolean
  onMore: () => void
}) {
  const [copied, setCopied] = useState<string | null>(null)
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      window.setTimeout(() => setCopied(null), 2000)
    } catch {
      toast.error("Couldn't copy. Your browser blocked the clipboard.")
    }
  }
  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">
          {result.created === 0
            ? "Nobody was added."
            : `${result.created} ${result.created === 1 ? "request" : "requests"} added.`}
        </p>
        {result.created > 0 && (
          <p className="text-sm text-muted-foreground">
            {linkOnly
              ? "Share each link with its customer. Anyone with a link can use it, so send it only to them."
              : "They go out within a few minutes. Follow them in the Requests tab."}
          </p>
        )}
      </div>

      {result.links.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {result.links.map((l) => (
            <li key={l.url} className="flex items-center gap-3 px-3 py-2">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{l.name}</span>
                <span className="truncate font-mono text-xs text-muted-foreground">{l.url}</span>
              </div>
              <Button variant="outline" size="sm" onClick={() => copy(l.url)}>
                {copied === l.url ? <Check /> : <Copy />}
                {copied === l.url ? "Copied" : "Copy"}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {result.skipped.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Skipped ({result.skipped.length})</p>
          <ul className="divide-y overflow-hidden rounded-lg border bg-card text-sm">
            {result.skipped.slice(0, 100).map((s) => (
              <li key={`${s.row}-${s.reason}`} className="flex justify-between gap-3 px-3 py-1.5">
                <span className="truncate">{s.name || `Row ${s.row}`}</span>
                <span className="shrink-0 text-muted-foreground">
                  {SKIP_REASON[s.reason] ?? s.reason}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <Button variant="outline" onClick={onMore}>
          Ask more customers
        </Button>
      </div>
    </div>
  )
}
