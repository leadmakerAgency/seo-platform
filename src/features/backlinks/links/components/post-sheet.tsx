"use client"

import { ArrowUpRight, Check, Trash2, TriangleAlert } from "@/components/icons"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { CopyButton } from "../../manual/components/bits"
import { LoginSection } from "../../manual/components/login-section"
import { PAID_LINK_RULE } from "../../manual/components/outreach-panel"
import type { LoginOption, MemberOption } from "../../manual/queries"
import { addWeeklyLogin, deleteWeeklyPost, linkWeeklyLogin, saveWeeklyPost } from "../actions"
import {
  POST_STATUS_META,
  POST_TYPE_LABELS,
  relevanceBand,
  WEEKLY_POST_TYPES,
  type PostStatus,
  type PostType,
} from "../constants"
import type { WeeklyPost, WeeklySite } from "../queries"
import { timingWarnings, weekLabel } from "../week"

const NONE = "__none"

/** One line of the week: the site's rules and login, the text, and one box for the live link. */
export function PostSheet({
  open,
  post: p,
  clientId,
  week,
  today,
  posts,
  sites,
  logins,
  members,
  memberId,
  website,
  canWork,
  onCreated,
  onClose,
}: {
  open: boolean
  /** Null: a new line. */
  post: WeeklyPost | null
  clientId: string
  week: string
  today: string
  posts: WeeklyPost[]
  sites: WeeklySite[]
  logins: LoginOption[]
  members: MemberOption[]
  memberId: string
  website: string | null
  canWork: boolean
  onCreated: (id: string) => void
  onClose: () => void
}) {
  const [f, setF] = useState({
    siteId: p?.siteId ?? "",
    type: (p?.type ?? "") as PostType | "",
    title: p?.title ?? "",
    brief: p?.brief ?? "",
    draft: p?.draft ?? "",
    targetUrl: p ? (p.targetUrl ?? "") : (website ?? ""),
    anchor: p?.anchor ?? "",
    assignedTo: p ? (p.assignedTo?.id ?? NONE) : members.some((m) => m.id === memberId) ? memberId : NONE,
    dueOn: p?.dueOn ?? "",
    liveUrl: p?.liveUrl ?? "",
    liveOn: p?.liveOn ?? "",
    cost: p?.costUsd == null ? "" : String(p.costUsd),
    notes: p?.notes ?? "",
  })
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [removing, setRemoving] = useState(false)
  const [pending, startTransition] = useTransition()
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  const site = sites.find((s) => s.id === f.siteId) ?? null
  const choices = sites
    .filter((s) => s.status === "active" || s.id === p?.siteId)
    .sort((a, b) => (b.topicFit ?? 0) - (a.topicFit ?? 0) || a.name.localeCompare(b.name))
  const types: readonly PostType[] = site?.postTypes.length ? site.postTypes : WEEKLY_POST_TYPES
  const shownTypes = f.type && !types.includes(f.type) ? [f.type, ...types] : types
  const done = p?.status === "live" || p?.status === "gone"
  const waits = site && !done ? timingWarnings(site, week, posts, p?.id ?? null) : []

  function pickSite(id: string) {
    const next = sites.find((s) => s.id === id)
    const keep = f.type && (!next?.postTypes.length || next.postTypes.includes(f.type))
    set({ siteId: id, type: keep ? f.type : (next?.postTypes[0] ?? "") })
  }

  function save(status: PostStatus, message: string, close = false) {
    if (f.cost.trim() !== "" && !Number.isFinite(Number(f.cost))) {
      setErrors({ costUsd: "Use a number." })
      return
    }
    setErrors({})
    startTransition(async () => {
      const r = await saveWeeklyPost(clientId, {
        id: p?.id,
        siteId: f.siteId || null,
        type: f.type,
        weekStart: week,
        status,
        title: f.title,
        brief: f.brief,
        draft: f.draft,
        targetUrl: f.targetUrl,
        anchor: f.anchor,
        assignedTo: f.assignedTo === NONE ? null : f.assignedTo,
        dueOn: f.dueOn,
        liveUrl: f.liveUrl,
        liveOn: status === "live" || status === "gone" ? f.liveOn : "",
        costUsd: f.cost.trim() === "" ? null : Number(f.cost),
        notes: f.notes,
      })
      if (!r.ok) {
        // A refused live link comes back without a field name.
        setErrors(r.fieldErrors ?? (/link/i.test(r.error) ? { liveUrl: r.error } : { form: r.error }))
        return
      }
      toast.success(message)
      if (close) onClose()
      else if (!p) onCreated(r.data.id)
    })
  }

  function remove() {
    if (!p) return
    startTransition(async () => {
      const r = await deleteWeeklyPost(p.id)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success("Deleted.")
      onClose()
    })
  }

  const status: PostStatus = p?.status ?? "planned"
  const relevance = relevanceBand(site?.topicFit ?? null)
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-xl">
        <SheetHeader className="border-b">
          {p && (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusTag tone={POST_STATUS_META[p.status].tone}>{POST_STATUS_META[p.status].label}</StatusTag>
              {p.counted && <span className="text-xs text-muted-foreground">Counts for this client&apos;s month</span>}
            </div>
          )}
          <SheetTitle className="text-lg">{p ? p.siteName : "Add a line"}</SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Week of {weekLabel(week)}</span>
            {site && (
              <a
                href={site.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 text-brand hover:underline"
              >
                Open the site <ArrowUpRight className="size-3.5" aria-hidden />
              </a>
            )}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4 text-sm">
          <section className="flex flex-col gap-4" aria-label="The post">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.siteId) || undefined}>
                <FieldLabel htmlFor="post-site">Site</FieldLabel>
                <Select value={f.siteId} onValueChange={pickSite} disabled={!canWork || done}>
                  <SelectTrigger id="post-site" className="w-full">
                    <SelectValue placeholder={p ? p.siteName : "Pick one of My sites"} />
                  </SelectTrigger>
                  <SelectContent>
                    {choices.map((s) => {
                      const band = relevanceBand(s.topicFit)
                      return (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                          {band && <span className="text-muted-foreground"> · {band.label}</span>}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
                {errors.siteId && <FieldError>{errors.siteId}</FieldError>}
              </Field>
              <Field data-invalid={Boolean(errors.type) || undefined}>
                <FieldLabel htmlFor="post-type">Type</FieldLabel>
                <Select value={f.type} onValueChange={(v) => set({ type: v as PostType })} disabled={!canWork}>
                  <SelectTrigger id="post-type" className="w-full">
                    <SelectValue placeholder="What kind of post" />
                  </SelectTrigger>
                  <SelectContent>
                    {shownTypes.map((t) => (
                      <SelectItem key={t} value={t}>
                        {POST_TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.type && <FieldError>{errors.type}</FieldError>}
              </Field>
              <Field>
                <FieldLabel htmlFor="post-who">Who</FieldLabel>
                <Select value={f.assignedTo} onValueChange={(v) => set({ assignedTo: v })} disabled={!canWork}>
                  <SelectTrigger id="post-who" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Nobody yet</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field data-invalid={Boolean(errors.dueOn) || undefined}>
                <FieldLabel htmlFor="post-due">Due on (optional)</FieldLabel>
                <Input
                  id="post-due"
                  type="date"
                  value={f.dueOn}
                  onChange={(e) => set({ dueOn: e.target.value })}
                  disabled={!canWork}
                />
                {errors.dueOn && <FieldError>{errors.dueOn}</FieldError>}
              </Field>
            </div>
            {waits.map((w) => (
              <p key={w} className="flex items-start gap-1.5 text-[13px] text-warning">
                <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> {w}
              </p>
            ))}
            {relevance?.label === "Low" && !done && (
              <p className="text-[13px] text-warning">This site has Low relevance for the client, so a link there helps little.</p>
            )}
            <Field data-invalid={Boolean(errors.title) || undefined}>
              <FieldLabel htmlFor="post-title">What to post</FieldLabel>
              <Input
                id="post-title"
                value={f.title}
                maxLength={300}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="Answer: how long until turmeric soap shows results?"
                disabled={!canWork}
              />
              {errors.title && <FieldError>{errors.title}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.brief) || undefined}>
              <FieldLabel htmlFor="post-brief">Instructions (optional)</FieldLabel>
              <Textarea
                id="post-brief"
                value={f.brief}
                rows={2}
                maxLength={1000}
                onChange={(e) => set({ brief: e.target.value })}
                placeholder="What to say, what to avoid"
                disabled={!canWork}
              />
              {errors.brief && <FieldError>{errors.brief}</FieldError>}
            </Field>
          </section>

          {site && (site.rulesNote || site.rulesUrl || site.howTo || site.warnings) && (
            <section className="flex flex-col gap-1.5" aria-label="The site's rules">
              <h3 className="font-semibold">Rules and how to post</h3>
              {site.rulesNote && <p>{site.rulesNote}</p>}
              {site.howTo && <p className="whitespace-pre-line text-muted-foreground">{site.howTo}</p>}
              {site.warnings && <p className="text-warning">{site.warnings}</p>}
              {site.rulesUrl && (
                <a
                  href={site.rulesUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="w-fit text-brand hover:underline"
                >
                  Read the site&apos;s rules
                </a>
              )}
            </section>
          )}

          {site && p && (
            <LoginSection
              key={site.id}
              current={site.login}
              logins={logins}
              canWork={canWork}
              siteName={site.name}
              siteUrl={site.url}
              onLink={(id) => linkWeeklyLogin(clientId, site.id, id)}
              onAdd={(login) => addWeeklyLogin(site.id, login)}
            />
          )}

          <section className="flex flex-col gap-4" aria-label="The text">
            <Field data-invalid={Boolean(errors.draft) || undefined}>
              <FieldLabel htmlFor="post-draft" className="justify-between">
                Text <CopyButton value={f.draft} label="the text" />
              </FieldLabel>
              <Textarea
                id="post-draft"
                value={f.draft}
                rows={p ? 7 : 3}
                maxLength={8000}
                onChange={(e) => set({ draft: e.target.value })}
                disabled={!canWork}
              />
              {errors.draft ? (
                <FieldError>{errors.draft}</FieldError>
              ) : (
                <FieldDescription>
                  Write it new for each site, as someone from the business. No promises about results or prices.
                </FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.targetUrl) || undefined}>
              <FieldLabel htmlFor="post-target" className="justify-between">
                Page to link to <CopyButton value={f.targetUrl} label="the page address" />
              </FieldLabel>
              <Input
                id="post-target"
                value={f.targetUrl}
                onChange={(e) => set({ targetUrl: e.target.value })}
                placeholder="https://"
                disabled={!canWork}
              />
              {errors.targetUrl && <FieldError>{errors.targetUrl}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.anchor) || undefined}>
              <FieldLabel htmlFor="post-anchor">Words to link (optional)</FieldLabel>
              <Input
                id="post-anchor"
                value={f.anchor}
                maxLength={200}
                onChange={(e) => set({ anchor: e.target.value })}
                disabled={!canWork}
              />
              {errors.anchor && <FieldError>{errors.anchor}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.costUsd) || undefined}>
              <FieldLabel htmlFor="post-cost">Cost paid in USD (optional)</FieldLabel>
              <Input
                id="post-cost"
                inputMode="decimal"
                value={f.cost}
                onChange={(e) => set({ cost: e.target.value })}
                className="sm:w-40"
                disabled={!canWork}
              />
              {errors.costUsd && <FieldError>{errors.costUsd}</FieldError>}
              {Number(f.cost) > 0 && <FieldDescription className="text-warning">{PAID_LINK_RULE}</FieldDescription>}
            </Field>
            <Field data-invalid={Boolean(errors.notes) || undefined}>
              <FieldLabel htmlFor="post-notes">Notes (optional)</FieldLabel>
              <Textarea
                id="post-notes"
                value={f.notes}
                rows={2}
                maxLength={2000}
                onChange={(e) => set({ notes: e.target.value })}
                placeholder="Never put passwords here."
                disabled={!canWork}
              />
              {errors.notes && <FieldError>{errors.notes}</FieldError>}
            </Field>
          </section>

          {p && (
            <section className="flex flex-col gap-3 rounded-lg border bg-brand-soft p-4" aria-label="The live link">
              <Field data-invalid={Boolean(errors.liveUrl) || undefined}>
                <FieldLabel htmlFor="post-live">{done ? "Live link" : "Paste the live link"}</FieldLabel>
                <Input
                  id="post-live"
                  value={f.liveUrl}
                  onChange={(e) => set({ liveUrl: e.target.value })}
                  placeholder="The address of the post itself"
                  className="bg-card"
                  disabled={!canWork}
                />
                {errors.liveUrl && <FieldError>{errors.liveUrl}</FieldError>}
              </Field>
              {done && (
                <Field data-invalid={Boolean(errors.liveOn) || undefined}>
                  <FieldLabel htmlFor="post-live-on">Live on</FieldLabel>
                  <Input
                    id="post-live-on"
                    type="date"
                    max={today}
                    value={f.liveOn}
                    onChange={(e) => set({ liveOn: e.target.value })}
                    className="bg-card sm:w-44"
                    disabled={!canWork}
                  />
                  {errors.liveOn && <FieldError>{errors.liveOn}</FieldError>}
                </Field>
              )}
              {canWork && p.status !== "live" && (
                <Button
                  className="self-start"
                  onClick={() => save("live", "Live. It counts for the month.", true)}
                  disabled={pending || !f.liveUrl.trim()}
                >
                  <Check /> Mark as live
                </Button>
              )}
              {canWork && p.status === "live" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="self-start"
                  onClick={() => save("gone", "Marked as gone.")}
                  disabled={pending}
                >
                  The link is gone
                </Button>
              )}
            </section>
          )}
          {errors.form && <p className="text-danger">{errors.form}</p>}
        </div>

        {canWork && (
          <SheetFooter className="flex-row flex-wrap items-center gap-2 border-t">
            <Button onClick={() => save(status, p ? "Saved." : "Added to the week.")} disabled={pending}>
              {pending ? "Saving…" : p ? "Save" : "Add to the week"}
            </Button>
            {p?.status === "planned" && (
              <Button variant="outline" onClick={() => save("doing", "Started.")} disabled={pending}>
                Start
              </Button>
            )}
            {p && (p.status === "planned" || p.status === "doing") && (
              <Button variant="ghost" onClick={() => save("skipped", "Skipped.", true)} disabled={pending}>
                Skip
              </Button>
            )}
            {p?.status === "skipped" && (
              <Button variant="outline" onClick={() => save("planned", "Back on the list.")} disabled={pending}>
                Plan it again
              </Button>
            )}
            {p &&
              (removing ? (
                <span className="ml-auto flex items-center gap-2">
                  <span className="text-[13px]">{p.counted ? "Delete it? It stops counting." : "Delete it?"}</span>
                  <Button size="sm" variant="destructive" onClick={remove} disabled={pending}>
                    Delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(false)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <Button
                  size="icon"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => setRemoving(true)}
                  aria-label="Delete this line"
                >
                  <Trash2 />
                </Button>
              ))}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
