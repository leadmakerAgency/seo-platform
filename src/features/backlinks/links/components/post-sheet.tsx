"use client"

import { TriangleAlert } from "@/components/icons"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { PAID_LINK_RULE } from "../../manual/components/outreach-panel"
import type { MemberOption } from "../../manual/queries"
import { saveWeeklyPost } from "../actions"
import {
  POST_TYPE_LABELS,
  relevanceBand,
  WEEKLY_POST_TYPES,
  type PostType,
} from "../constants"
import { whatToPost, type SharePage } from "../plan"
import type { WeeklyPost, WeeklySite } from "../queries"
import { timingWarnings, weekLabel } from "../week"

const NONE = "__none"

/** What a line of the week is: the site, the kind of post, who does it and what it shares. The work itself is WorkSheet. */
export function PostSheet({
  post: p,
  clientId,
  week,
  posts,
  sites,
  pages,
  members,
  memberId,
  website,
  onSaved,
  onClose,
}: {
  /** Null: a new line. */
  post: WeeklyPost | null
  clientId: string
  week: string
  posts: WeeklyPost[]
  sites: WeeklySite[]
  pages: SharePage[]
  members: MemberOption[]
  memberId: string
  website: string | null
  /** Opens the line to work on it. */
  onSaved: (id: string) => void
  onClose: () => void
}) {
  const [f, setF] = useState({
    siteId: p?.siteId ?? "",
    type: (p?.type ?? "") as PostType | "",
    title: p?.title ?? "",
    brief: p?.brief ?? "",
    articleId: p?.articleId ?? null,
    mediaId: p?.mediaId ?? null,
    targetUrl: p ? (p.targetUrl ?? "") : (website ?? ""),
    assignedTo: p ? (p.assignedTo?.id ?? NONE) : members.some((m) => m.id === memberId) ? memberId : NONE,
    dueOn: p?.dueOn ?? "",
    cost: p?.costUsd == null ? "" : String(p.costUsd),
    notes: p?.notes ?? "",
  })
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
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

  /** Sharing another page also fills in what to post, unless someone wrote that by hand. */
  function share(at: string) {
    const page = pages[Number(at)]
    if (!page) return
    const type = f.type || "blog_sharing"
    const old = pages.find((x) => x.url === f.targetUrl)
    const ours = !f.title.trim() || (old && f.title === whatToPost(type, old.title))
    set({
      articleId: page.articleId,
      targetUrl: page.url,
      ...(type === "image_sharing" && page.imageId ? { mediaId: page.imageId } : {}),
      ...(ours ? { title: whatToPost(type, page.title) } : {}),
    })
  }

  function save() {
    if (f.cost.trim() !== "" && !Number.isFinite(Number(f.cost))) {
      setErrors({ costUsd: "Use a number." })
      return
    }
    setErrors({})
    startTransition(async () => {
      const r = await saveWeeklyPost(clientId, {
        ...(p ? { id: p.id } : { weekStart: week, status: "planned" as const }),
        ...(f.siteId ? { siteId: f.siteId } : {}),
        ...(f.type ? { type: f.type } : {}),
        title: f.title,
        brief: f.brief,
        articleId: f.articleId,
        mediaId: f.mediaId,
        targetUrl: f.targetUrl,
        assignedTo: f.assignedTo === NONE ? null : f.assignedTo,
        dueOn: f.dueOn,
        costUsd: f.cost.trim() === "" ? null : Number(f.cost),
        notes: f.notes,
      })
      if (!r.ok) {
        setErrors(r.fieldErrors ?? { form: r.error })
        return
      }
      toast.success(p ? "Saved." : "Added to the week.")
      onSaved(r.data.id)
    })
  }

  const relevance = relevanceBand(site?.topicFit ?? null)
  const shared = pages.findIndex((x) => x.url === f.targetUrl)
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="border-b">
          <SheetTitle className="text-lg">{p ? `Edit: ${p.siteName}` : "Add a line"}</SheetTitle>
          <SheetDescription>Week of {weekLabel(week)}</SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4 text-sm">
          <section className="flex flex-col gap-4" aria-label="The post">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.siteId) || undefined}>
                <FieldLabel htmlFor="post-site">Site</FieldLabel>
                <Select value={f.siteId} onValueChange={pickSite} disabled={done}>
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
                <Select value={f.type} onValueChange={(v) => set({ type: v as PostType })}>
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
                <Select value={f.assignedTo} onValueChange={(v) => set({ assignedTo: v })}>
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
              />
              {errors.title && <FieldError>{errors.title}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.brief) || undefined}>
              <FieldLabel htmlFor="post-brief">
                {f.type === "qa_submission" ? "The question to answer (or paste it later)" : "Instructions (optional)"}
              </FieldLabel>
              <Textarea
                id="post-brief"
                value={f.brief}
                rows={2}
                maxLength={1000}
                onChange={(e) => set({ brief: e.target.value })}
                placeholder={f.type === "qa_submission" ? "A real question from the site" : "What to say, what to avoid"}
              />
              {errors.brief && <FieldError>{errors.brief}</FieldError>}
            </Field>
          </section>

          <section className="flex flex-col gap-4" aria-label="What it shares">
            {pages.length > 0 && (
              <Field>
                <FieldLabel htmlFor="post-share">Article to share</FieldLabel>
                <Select value={shared < 0 ? "" : String(shared)} onValueChange={share}>
                  <SelectTrigger id="post-share" className="w-full">
                    <SelectValue placeholder="Pick one, or use another page below" />
                  </SelectTrigger>
                  <SelectContent>
                    {pages.map((x, i) => (
                      <SelectItem key={x.url} value={String(i)}>
                        {x.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field data-invalid={Boolean(errors.targetUrl) || undefined}>
              <FieldLabel htmlFor="post-target">Page to link to</FieldLabel>
              <Input
                id="post-target"
                value={f.targetUrl}
                onChange={(e) =>
                  set({ targetUrl: e.target.value, articleId: pages.find((x) => x.url === e.target.value)?.articleId ?? null })
                }
                placeholder="https://"
              />
              {errors.targetUrl && <FieldError>{errors.targetUrl}</FieldError>}
            </Field>
            <Field data-invalid={Boolean(errors.costUsd) || undefined}>
              <FieldLabel htmlFor="post-cost">Cost paid in USD (optional)</FieldLabel>
              <Input
                id="post-cost"
                inputMode="decimal"
                value={f.cost}
                onChange={(e) => set({ cost: e.target.value })}
                className="sm:w-40"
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
              />
              {errors.notes && <FieldError>{errors.notes}</FieldError>}
            </Field>
          </section>

          {errors.form && <p className="text-danger">{errors.form}</p>}
        </div>

        <SheetFooter className="flex-row items-center gap-2 border-t">
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : p ? "Save" : "Add to the week"}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
