"use client"

import { FileText, Upload, X } from "@/components/icons"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { formatPlainDay } from "../../manual/components/bits"
import { addReportLinks, savedLinkKeys } from "../actions"
import { POST_TYPE_LABELS, type PostType } from "../constants"
import { findDate, parseCsv, parsePaste, parseTable, reviewLinks, type LinkState, type Parsed, type PreviewLink } from "../paste"
import { LINKS_PER_CALL, MAX_LINKS } from "../schemas"
import { MADE_BY_LABELS, periodFor, type Period } from "../sheet"

const LEFT_OUT: Record<Exclude<LinkState, "new">, string> = {
  saved: "Already saved",
  twice: "Listed twice",
  own: "The client's own website",
  invalid: "Not a working address",
}
const TYPES = Object.keys(POST_TYPE_LABELS) as PostType[]
const STEP = 100

type Item = PreviewLink & { no: number }
type Preview = { items: Item[]; noLink: string[]; fileName: string | null }

const links = (n: number) => `${formatNumber(n)} ${n === 1 ? "link" : "links"}`

/**
 * Add links made outside the app: paste them or pick a file, look at what was understood, then
 * save. Nothing is saved before the last button.
 */
export function AddLinksDialog({
  clientId,
  from,
  ownHost,
  today,
  period,
  href,
  onClose,
}: {
  clientId: string
  from: "paste" | "file"
  ownHost: string | null
  today: string
  /** The period on screen; a past one gives the date for links without their own. */
  period: Period
  href: string
  onClose: () => void
}) {
  const router = useRouter()
  const [text, setText] = useState("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [day, setDay] = useState(period.to < today ? period.to : today)
  // For a file the person has to say it, because it decides what counts as our work.
  const [madeBy, setMadeBy] = useState<"team" | "vendor" | null>(from === "paste" ? "team" : null)
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState<{ url: string; reason: string }[] | null>(null)
  const [progress, setProgress] = useState(0)
  const [limit, setLimit] = useState(STEP)
  const [over, setOver] = useState(false)
  const [pending, startTransition] = useTransition()

  const fresh = useMemo(() => preview?.items.filter((i) => i.state === "new") ?? [], [preview])
  const leftOut = useMemo(() => preview?.items.filter((i) => i.state !== "new") ?? [], [preview])
  const noType = fresh.filter((i) => !i.type).length
  const noDate = fresh.filter((i) => !i.liveOn).length

  function show(read: () => Promise<Parsed>, fileName: string | null) {
    setError(null)
    startTransition(async () => {
      try {
        const parsed = await read()
        if (parsed.links.length === 0) {
          setError(
            fileName
              ? "No links were found in this file. It needs one row per link, with the full address."
              : "No links were found. Paste full addresses starting with https://",
          )
          return
        }
        const saved = await savedLinkKeys(clientId)
        if (!saved.ok) {
          setError(saved.error)
          return
        }
        const items = reviewLinks(parsed.links, { saved: new Set(saved.data), ownHost, today }).map((l, no) => ({ ...l, no }))
        const news = items.filter((i) => i.state === "new").length
        if (news > MAX_LINKS) {
          setError(`That's ${links(news)}. Add at most ${formatNumber(MAX_LINKS)} at a time.`)
          return
        }
        const inName = fileName ? findDate(fileName) : null
        if (inName && inName <= today) setDay(inName)
        setPreview({ items, noLink: parsed.noLink, fileName })
      } catch (e) {
        // The reader explains what's wrong with a file in its own words.
        setError(e instanceof Error && e.name === "FileProblem" ? e.message : "This couldn't be read. Check it and try again.")
      }
    })
  }

  function pickFile(file: File | undefined) {
    if (!file) return
    const name = file.name.slice(0, 200)
    if (file.size > 2 * 1024 * 1024) return setError("The file is larger than 2 MB. Split it into smaller files.")
    if (!/\.(xlsx|csv)$/i.test(name)) return setError("Pick an Excel .xlsx file or a .csv file. An old .xls can be saved again as .xlsx.")
    show(async () => {
      if (/\.csv$/i.test(name)) return parseCsv(await file.text())
      const { readXlsx } = await import("../xlsx")
      const tabs = readXlsx(new Uint8Array(await file.arrayBuffer())).map(parseTable)
      return { links: tabs.flatMap((t) => t.links), noLink: tabs.flatMap((t) => t.noLink) }
    }, name)
  }

  const change = (patch: (i: Item) => Item | null) =>
    setPreview((p) => p && { ...p, items: p.items.flatMap((i) => patch(i) ?? []) })

  function save() {
    if (!madeBy || noType > 0 || fresh.length === 0) return
    setError(null)
    setProgress(0)
    startTransition(async () => {
      let importId: string | null = null
      let added = 0
      let duplicates = 0
      const problems: { url: string; reason: string }[] = []
      const fail = (message: string) => {
        setError(added > 0 ? `${message} ${links(added)} were saved before that; press the button again for the rest.` : message)
        if (added > 0) router.refresh()
      }
      for (let i = 0; i < fresh.length; i += LINKS_PER_CALL) {
        const group = fresh.slice(i, i + LINKS_PER_CALL)
        const r: Awaited<ReturnType<typeof addReportLinks>> = await addReportLinks(clientId, {
          madeBy,
          fileName: preview?.fileName ?? null,
          importId,
          links: group.map((l) => ({
            url: l.url,
            type: l.type!,
            liveOn: l.liveOn ?? day,
            siteName: l.siteName,
            title: l.title,
            targetUrl: l.targetUrl,
          })),
        }).catch(() => ({ ok: false as const, error: "The connection was lost." }))
        if (!r.ok) return fail(r.error)
        importId = r.data.importId
        added += r.data.added
        duplicates += r.data.duplicates
        problems.push(...r.data.refused)
        // What is saved leaves the list, so a second try only sends the rest.
        const done = new Set(group.map((l) => l.no))
        change((x) => (done.has(x.no) ? null : x))
        setProgress(i + group.length)
      }
      if (added > 0) toast.success(`${links(added)} added.${duplicates ? ` ${links(duplicates)} were saved already.` : ""}`)
      const days = fresh.map((l) => l.liveOn ?? day)
      if (added > 0 && days.some((d) => d < period.from || d > period.to)) router.push(href + periodFor(days, today), { scroll: false })
      else router.refresh()
      if (problems.length > 0) setRefused(problems)
      else if (added === 0) setError("Nothing was added: these links are saved already.")
      else onClose()
    })
  }

  const title = from === "file" ? "Import a sheet" : "Add links"
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {refused
              ? "These links couldn't be saved. The others are in the report."
              : preview
                ? "Check what was understood. Nothing is saved yet."
                : from === "file"
                  ? "An Excel or CSV file with one row per link, like the outside company's weekly report."
                  : "For links made outside the app. Links that go live under One-time and Weekly are here already."}
          </DialogDescription>
        </DialogHeader>

        {refused ? (
          <ul className="divide-y overflow-y-auto rounded-lg border text-sm">
            {refused.map((r) => (
              <li key={r.url} className="px-3 py-2">
                <span className="block truncate">{r.url}</span>
                <span className="text-[13px] text-warning">{r.reason}</span>
              </li>
            ))}
          </ul>
        ) : !preview ? (
          from === "paste" ? (
            <Field>
              <FieldLabel htmlFor="paste-links">Links</FieldLabel>
              <Textarea
                id="paste-links"
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={"https://medium.com/@brand/first-post\nhttps://www.pinterest.com/pin/123456"}
                className="max-h-[50svh] min-h-48 font-mono text-[13px]"
              />
              <FieldDescription>One link per line, or rows copied from Google Sheets or Excel.</FieldDescription>
            </Field>
          ) : (
            <label
              onDragOver={(e) => {
                e.preventDefault()
                setOver(true)
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setOver(false)
                if (!pending) pickFile(e.dataTransfer.files[0])
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center text-sm focus-within:ring-2 focus-within:ring-ring/35 hover:bg-muted/60",
                over && "border-primary bg-brand-soft",
              )}
            >
              <Upload className="size-5 text-muted-foreground" aria-hidden />
              <span className="font-medium">{pending ? "Reading the file…" : "Choose a file or drop it here"}</span>
              <span className="text-[13px] text-muted-foreground">
                .xlsx or .csv, up to 2 MB and {formatNumber(MAX_LINKS)} links. The names of the tabs become the types.
              </span>
              <input
                type="file"
                accept=".xlsx,.csv"
                className="sr-only"
                disabled={pending}
                onChange={(e) => {
                  pickFile(e.target.files?.[0])
                  // Lets the same file be picked again after a correction.
                  e.target.value = ""
                }}
              />
            </label>
          )
        ) : (
          <>
            {preview.fileName && (
              <p className="flex items-center gap-1.5 text-sm">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{preview.fileName}</span>
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2 text-sm">
                <span id="made-by" className="font-medium">
                  Who made these links
                </span>
                <div role="group" aria-labelledby="made-by" className="flex gap-1.5">
                  {(["team", "vendor"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={madeBy === m}
                      onClick={() => setMadeBy(m)}
                      disabled={pending}
                      className={cn(
                        "h-8 rounded-md border px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/35",
                        madeBy === m
                          ? "border-primary/40 bg-brand-soft font-medium text-foreground"
                          : "bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {MADE_BY_LABELS[m]}
                    </button>
                  ))}
                </div>
                <span className="text-[13px] text-muted-foreground">
                  {madeBy === null
                    ? "Pick one. Only our team's links count as delivered."
                    : madeBy === "team"
                      ? "Each link counts as one delivered backlink in its month."
                      : "Kept in the report, but not counted as delivered by us."}
                </span>
              </div>
              {noDate > 0 && (
                <Field>
                  <FieldLabel htmlFor="links-day">Live on</FieldLabel>
                  <Input
                    id="links-day"
                    type="date"
                    min="2000-01-01"
                    max={today}
                    value={day}
                    disabled={pending}
                    onChange={(e) => setDay(e.target.value)}
                  />
                  <FieldDescription>
                    {noDate === fresh.length ? "Used for all of them." : `Used for the ${links(noDate)} without a date.`}
                  </FieldDescription>
                </Field>
              )}
            </div>

            {noType > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-sm">
                <span>
                  {links(noType)} {noType === 1 ? "has" : "have"} no type yet.
                </span>
                <TypeSelect
                  label="Type for every link without one"
                  value={null}
                  placeholder="Set them all to…"
                  disabled={pending}
                  onChange={(t) => change((i) => (i.state === "new" && !i.type ? { ...i, type: t } : i))}
                />
              </div>
            )}

            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
              {fresh.length > 0 && (
                <ul className="divide-y rounded-lg border" aria-label="Links to add">
                  {fresh.slice(0, limit).map((i) => (
                    <li key={i.no} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm sm:flex-nowrap">
                      <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                        <span className="block truncate" title={i.url}>
                          {i.url}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[i.siteName ?? i.key.split(/[/?]/)[0], i.liveOn && formatPlainDay(i.liveOn)].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                      <TypeSelect
                        label={`Type of ${i.url}`}
                        value={i.type}
                        placeholder="Pick a type"
                        disabled={pending}
                        onChange={(t) => change((x) => (x.no === i.no ? { ...x, type: t } : x))}
                      />
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={pending}
                        aria-label={`Leave out ${i.url}`}
                        onClick={() => change((x) => (x.no === i.no ? null : x))}
                      >
                        <X />
                      </Button>
                    </li>
                  ))}
                  {fresh.length > limit && (
                    <li className="p-1.5 text-center">
                      <Button size="sm" variant="ghost" onClick={() => setLimit((n) => n + STEP)}>
                        Show {formatNumber(Math.min(STEP, fresh.length - limit))} more
                      </Button>
                    </li>
                  )}
                </ul>
              )}
              {fresh.length === 0 && (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  Nothing new to add. {leftOut.length > 0 && "See below why each link was left out."}
                </p>
              )}
              {leftOut.length > 0 && (
                <details className="rounded-lg border px-3 py-2 text-sm">
                  <summary className="cursor-pointer marker:text-muted-foreground">{links(leftOut.length)} left out</summary>
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {leftOut.slice(0, 300).map((i) => (
                      <li key={i.no} className="flex justify-between gap-3 text-[13px]">
                        <span className="min-w-0 truncate">{i.url}</span>
                        <span className="shrink-0 text-muted-foreground">{LEFT_OUT[i.state as Exclude<LinkState, "new">]}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {preview.noLink.length > 0 && (
                <details className="rounded-lg border px-3 py-2 text-sm">
                  <summary className="cursor-pointer marker:text-muted-foreground">
                    {formatNumber(preview.noLink.length)} {preview.noLink.length === 1 ? "line" : "lines"} without a link
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1 text-[13px] text-muted-foreground">
                    {preview.noLink.slice(0, 100).map((l, n) => (
                      <li key={n} className="truncate">
                        {l}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          {refused ? (
            <Button onClick={onClose}>Close</Button>
          ) : (
            <>
              {preview && (
                <Button variant="ghost" className="sm:mr-auto" disabled={pending} onClick={() => setPreview(null)}>
                  Back
                </Button>
              )}
              <Button variant="outline" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              {preview ? (
                <Button disabled={pending || fresh.length === 0 || noType > 0 || !madeBy || (noDate > 0 && !day)} onClick={save}>
                  {pending ? (progress > 0 ? `Saved ${formatNumber(progress)}…` : "Saving…") : `Add ${links(fresh.length)}`}
                </Button>
              ) : (
                from === "paste" && (
                  <Button disabled={pending || !text.trim()} onClick={() => show(async () => parsePaste(text), null)}>
                    {pending ? "Checking…" : "Check links"}
                  </Button>
                )
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TypeSelect({
  label,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  label: string
  value: PostType | null
  placeholder: string
  disabled: boolean
  onChange: (t: PostType) => void
}) {
  return (
    <Select value={value ?? ""} onValueChange={(v) => onChange(v as PostType)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-44 shrink-0 bg-card" aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {TYPES.map((t) => (
          <SelectItem key={t} value={t}>
            {POST_TYPE_LABELS[t]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
