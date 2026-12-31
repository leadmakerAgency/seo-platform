"use client"

import { Check, Plus, ShieldCheck, TriangleAlert } from "@/components/icons"
import Link from "next/link"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { RelevanceTag } from "../../components/table-parts"
import { displayHost, siteKeyOf } from "../../site-key"
import { addWeeklySite, checkWeeklySite } from "../actions"
import type { PlaceCheck } from "../check-schema"
import { VERDICT_META, type PostType } from "../constants"
import { spaceOf, spaceProblem } from "../space"
import { EvidenceList } from "./evidence-list"
import { PostTypePicker } from "./weekly-dialogs"

const EMPTY = { url: "", name: "", postTypes: [] as PostType[], rulesNote: "", notes: "" }

/**
 * Manual Search → Weekly → Add by hand: paste the place, let the app read it against the client's
 * setup, see the verdict, then save (plan 13, Phase 5 and 4.8 step 5). A weak place can still be
 * added; it says why it's weak first.
 */
export function AddWeeklySite({
  clientId,
  sitesHref,
  from,
}: {
  clientId: string
  sitesHref: string
  /** Came from a big platform in the catalog: which one, and where to look for a place in it. */
  from: { name: string; howTo: string | null; url: string | null } | null
}) {
  const [form, setForm] = useState(EMPTY)
  const [check, setCheck] = useState<PlaceCheck | null>(null)
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [added, setAdded] = useState<string | null>(null)
  const [checking, startCheck] = useTransition()
  const [saving, startSave] = useTransition()
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }))

  const raw = form.url.trim()
  const url = !raw || /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  const key = url ? siteKeyOf(url) : null
  const space = url ? spaceOf(url) : null
  const whole = url ? spaceProblem(url) : null
  const ready = Boolean(key) && !whole
  const low = check?.topicFit != null && check.topicFit <= 2
  const weak = low || check?.verdict === "avoid" || Boolean(check?.warning)

  function run() {
    setErrors({})
    setAdded(null)
    startCheck(async () => {
      const r = await checkWeeklySite(clientId, form.url, form.name)
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        return
      }
      const found = r.data
      setCheck(found)
      // Fill what the person hasn't typed yet.
      setForm((f) => ({
        ...f,
        postTypes: f.postTypes.length ? f.postTypes : found.postTypes,
        rulesNote: f.rulesNote || (found.rulesNote ?? ""),
      }))
    })
  }

  function save() {
    setErrors({})
    startSave(async () => {
      const r = await addWeeklySite(clientId, { ...form, check: check && { ...check } })
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        return
      }
      const name = form.name || space?.name || (key ? displayHost(key.siteKey) : "The site")
      toast.success("Added to My sites.")
      setAdded(name)
      setForm(EMPTY)
      setCheck(null)
    })
  }

  const verdict = check?.verdict ? VERDICT_META[check.verdict] : null
  return (
    <section className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" aria-label="Add a site by hand">
      <div className="flex flex-col gap-4 rounded-lg border bg-card p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Add a site by hand</h2>
          <p className="text-sm text-muted-foreground">
            A place where this client can post something new again and again.
          </p>
        </div>
        {added && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-success-soft p-3 text-sm" role="status">
            <Check className="size-4 text-success" aria-hidden /> {added} is in My sites.
            <Link href={sitesHref} className="text-brand hover:underline">
              See My sites
            </Link>
          </p>
        )}
        {from && !added && (
          <div className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
            <p className="font-medium">Choose a place on {from.name}</p>
            {from.howTo && <p className="whitespace-pre-line text-muted-foreground">{from.howTo}</p>}
            {from.url && (
              <a
                href={from.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="w-fit text-brand hover:underline"
              >
                Open {from.name}
              </a>
            )}
          </div>
        )}
        <Field data-invalid={Boolean(errors.url) || undefined}>
          <FieldLabel htmlFor="weekly-url">Website or topic place</FieldLabel>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="weekly-url"
              value={form.url}
              onChange={(e) => {
                set({ url: e.target.value })
                setCheck(null)
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && ready && !checking) run()
              }}
              placeholder="https://www.reddit.com/r/SkincareAddiction"
            />
            <Button onClick={run} disabled={!ready || checking || saving} variant={check ? "outline" : "default"}>
              <ShieldCheck /> {checking ? "Reading the site…" : check ? "Check again" : "Check this site"}
            </Button>
          </div>
          {errors.url ? (
            <FieldError>{errors.url}</FieldError>
          ) : whole ? (
            <FieldDescription className="text-warning">{whole}</FieldDescription>
          ) : key ? (
            <FieldDescription>
              {space ? `Saved as ${space.name} on ${displayHost(key.siteKey)}` : `Saved as ${displayHost(key.siteKey)}`}
            </FieldDescription>
          ) : raw ? (
            <FieldDescription>That doesn&apos;t look like a website address yet.</FieldDescription>
          ) : (
            <FieldDescription>
              On a big site, paste the link of the topic place: a subreddit, a Quora Space, a Pinterest board, a
              group. The check takes about 20 seconds.
            </FieldDescription>
          )}
        </Field>
        {errors.form && <p className="text-sm text-danger">{errors.form}</p>}

        {check && (
          <>
            <Field data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="weekly-name">Name (optional)</FieldLabel>
              <Input
                id="weekly-name"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
                placeholder={space?.name ?? (key ? displayHost(key.siteKey) : "")}
                maxLength={120}
              />
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.postTypes) || undefined}>
              <FieldLabel id="weekly-types">What you&apos;ll post there</FieldLabel>
              <PostTypePicker labelledBy="weekly-types" value={form.postTypes} onChange={(postTypes) => set({ postTypes })} />
              {errors.postTypes && <FieldError>{errors.postTypes}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.rulesNote) || undefined}>
              <FieldLabel htmlFor="weekly-rules">The site&apos;s rules (optional)</FieldLabel>
              <Textarea
                id="weekly-rules"
                value={form.rulesNote}
                onChange={(e) => set({ rulesNote: e.target.value })}
                rows={2}
                maxLength={1000}
                placeholder="Links only in the weekly thread, no selling"
              />
              {errors.rulesNote && <FieldError>{errors.rulesNote}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.notes) || undefined}>
              <FieldLabel htmlFor="weekly-notes">Notes (optional)</FieldLabel>
              <Textarea
                id="weekly-notes"
                value={form.notes}
                onChange={(e) => set({ notes: e.target.value })}
                rows={2}
                maxLength={2000}
                placeholder="Why it fits this client. Never put passwords here."
              />
              {errors.notes && <FieldError>{errors.notes}</FieldError>}
            </Field>
            <Button className="self-start" onClick={save} disabled={saving || checking} variant={weak ? "outline" : "default"}>
              <Plus /> {saving ? "Adding…" : weak ? "Add it anyway" : "Add to My sites"}
            </Button>
          </>
        )}
      </div>

      <aside className="flex flex-col gap-3 rounded-lg border bg-card p-5 text-sm" aria-live="polite" aria-label="What the check says">
        <h3 className="font-semibold">What the check says</h3>
        {!check ? (
          <p className="text-muted-foreground">
            {checking
              ? "Reading the page, its rules and a post there…"
              : "Paste an address and check it. You'll see how it fits this client before anything is saved."}
          </p>
        ) : (
          <>
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
              <div className="flex items-center gap-2">
                <dt className="text-muted-foreground">Relevance</dt>
                <dd>
                  <RelevanceTag fit={check.topicFit} />
                </dd>
              </div>
              <div className="flex items-center gap-2">
                <dt className="text-muted-foreground">Verdict</dt>
                <dd>{verdict ? <StatusTag tone={verdict.tone}>{verdict.label}</StatusTag> : "Not checked"}</dd>
              </div>
            </dl>
            {check.why && <p>{check.why}</p>}
            {check.matches && <p className="text-muted-foreground">Matches: {check.matches}</p>}
            <EvidenceList items={check.evidence} />
            {!check.checkedPage && (
              <p className="text-muted-foreground">
                This site couldn&apos;t be opened automatically. Look at it yourself: posts should be public and links
                should show.
              </p>
            )}
            {check.note && <p className="text-muted-foreground">{check.note}</p>}
            {(low || check.warning) && (
              <p className="flex items-start gap-1.5 text-warning">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {check.warning ?? "It doesn't match this client's setup, so a link there helps little."}
                </span>
              </p>
            )}
          </>
        )}
      </aside>
    </section>
  )
}
