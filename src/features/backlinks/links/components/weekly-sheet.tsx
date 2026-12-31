"use client"

import { ArrowUpRight, Check, Play, PowerOff, RotateCcw, ShieldCheck, X } from "@/components/icons"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag, type Tone } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { displayUrl } from "@/lib/format"
import { formatDay, Spam, Strength } from "../../components/bits"
import { REJECT_LABELS } from "../../constants"
import { LoginSection } from "../../manual/components/login-section"
import type { LoginOption } from "../../manual/queries"
import { addWeeklyLogin, linkWeeklyLogin, recheckWeeklySite, updateWeeklySite, type WeeklyDecision } from "../actions"
import {
  FOUND_IN_LABELS,
  relevanceBand,
  VERDICT_META,
  weeklyFilterLabel,
  type PostSiteStatus,
  type SearchMode,
  type WeeklyList,
} from "../constants"
import type { WeeklySite } from "../queries"
import { EvidenceList } from "./evidence-list"
import { MoveKindButton } from "./move-button"
import { PostTypePicker } from "./weekly-dialogs"

const STATUS: Record<PostSiteStatus, { label: string; tone: Tone }> = {
  suggested: { label: "To review", tone: "warning" },
  more: { label: "More", tone: "neutral" },
  active: { label: "Approved", tone: "success" },
  paused: { label: "Paused", tone: "neutral" },
  rejected: { label: "Rejected", tone: "danger" },
  hidden: { label: "Hidden", tone: "neutral" },
}

/** One weekly site: decide on it, and keep what to post, its rules and notes. */
export function WeeklySheet({
  site: s,
  clientId,
  mode,
  list,
  canWork,
  pending,
  logins,
  onDecide,
  onReject,
  onClose,
}: {
  site: WeeklySite | null
  clientId: string
  mode: SearchMode
  list: WeeklyList
  canWork: boolean
  pending: boolean
  /** Null outside Manual Search: the login belongs to the posting work. */
  logins: LoginOption[] | null
  onDecide: (decision: Exclude<WeeklyDecision, "reject">) => void
  onReject: () => void
  onClose: () => void
}) {
  const waiting = s?.status === "suggested" || s?.status === "more"
  const blocked = s?.status === "hidden" && s.filterReason === "blocked"
  const relevance = relevanceBand(s?.topicFit ?? null)
  const verdict = s?.verdict ? VERDICT_META[s.verdict] : null
  const [checking, startCheck] = useTransition()

  function recheck() {
    if (!s) return
    startCheck(async () => {
      const r = await recheckWeeklySite(clientId, s.id)
      if (!r.ok) toast.error(r.error)
      else if (r.data.note) toast.warning(r.data.note)
      else toast.success("Checked again.")
    })
  }
  return (
    <Sheet open={Boolean(s)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        {s && (
          <>
            <SheetHeader className="border-b">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusTag tone={STATUS[s.status].tone}>{STATUS[s.status].label}</StatusTag>
                {s.foundIn.map((f) => (
                  <span key={f} className="rounded-sm bg-muted px-1.5 text-xs leading-5 text-muted-foreground">
                    {FOUND_IN_LABELS[f]}
                  </span>
                ))}
              </div>
              <SheetTitle className="text-lg">{s.name}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {s.name !== s.site && <span>{s.site}</span>}
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1 text-brand hover:underline"
                >
                  Open <ArrowUpRight className="size-3.5" aria-hidden />
                </a>
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-6 p-4 text-sm">
              {canWork && !blocked && (
                <div className="flex flex-wrap gap-2">
                  {(waiting || s.status === "rejected" || s.status === "hidden") && (
                    <Button onClick={() => onDecide("approve")} disabled={pending}>
                      <Check /> Approve
                    </Button>
                  )}
                  {s.status === "paused" && (
                    <Button onClick={() => onDecide("resume")} disabled={pending}>
                      <Play /> Post again
                    </Button>
                  )}
                  {s.status === "active" && (
                    <Button variant="outline" onClick={() => onDecide("pause")} disabled={pending}>
                      <PowerOff /> Pause
                    </Button>
                  )}
                  {s.status !== "rejected" && s.status !== "hidden" && (
                    <Button variant="outline" onClick={onReject} disabled={pending}>
                      <X /> Reject…
                    </Button>
                  )}
                  {list === "more" && mode !== "manual" && (
                    <Button variant="ghost" onClick={() => onDecide("promote")} disabled={pending}>
                      <RotateCcw /> Move to the top list
                    </Button>
                  )}
                  {/* A hand-added site has no list to wait in, so Approve is the way back. */}
                  {(s.status === "rejected" || s.status === "hidden") && mode !== "manual" && (
                    <Button variant="ghost" onClick={() => onDecide("restore")} disabled={pending}>
                      <RotateCcw /> Back to review
                    </Button>
                  )}
                  <Button variant="ghost" onClick={recheck} disabled={pending || checking}>
                    <ShieldCheck /> {checking ? "Reading the site…" : "Check this site"}
                  </Button>
                  {s.spaceKey === "" && s.status !== "hidden" && (
                    <MoveKindButton from="weekly" id={s.id} onMoved={onClose} />
                  )}
                </div>
              )}
              {s.status === "rejected" && s.rejectReason && (
                <p className="text-muted-foreground">
                  Rejected: {REJECT_LABELS[s.rejectReason]}
                  {s.rejectNote ? `. ${s.rejectNote}` : "."}
                </p>
              )}
              {s.status === "hidden" && s.filterReason && (
                <p className="text-muted-foreground">{weeklyFilterLabel(s.filterReason)}.</p>
              )}

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border p-3">
                <Fact label="Relevance">
                  {relevance ? <StatusTag tone={relevance.tone}>{relevance.label}</StatusTag> : "Not checked"}
                </Fact>
                <Fact label="Verdict">
                  {verdict ? <StatusTag tone={verdict.tone}>{verdict.label}</StatusTag> : "Not checked"}
                </Fact>
                <Fact label="Site strength">
                  <Strength place={s} />
                </Fact>
                <Fact label="Spam score">
                  <Spam spam={s.spam} />
                </Fact>
              </dl>

              {relevance?.label === "Low" && (
                <p className="text-warning">Low relevance: it doesn&apos;t match this client&apos;s setup well.</p>
              )}
              {s.warnings && <p className="text-warning">{s.warnings}</p>}

              {s.verdict && (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[13px] font-medium">The page</h3>
                  <EvidenceList items={s.evidence} />
                  {!s.checkedPage && (
                    <p className="text-muted-foreground">
                      Page not checked yet. Open it and check that posts are public and links show before you approve.
                    </p>
                  )}
                </section>
              )}
              {(s.why || s.matches) && (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[13px] font-medium">Why it was chosen</h3>
                  {s.why && <p>{s.why}</p>}
                  {s.matches && <p className="text-muted-foreground">Matches: {s.matches}</p>}
                </section>
              )}
              {s.rulesUrl && (
                <a
                  href={s.rulesUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex w-fit max-w-full items-center gap-1 text-brand hover:underline"
                >
                  <span className="truncate">The site&apos;s rules: {displayUrl(s.rulesUrl)}</span>
                  <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                </a>
              )}

              {s.howTo && (
                <section className="flex flex-col gap-1.5">
                  <h3 className="text-[13px] font-medium">How to post</h3>
                  <p className="whitespace-pre-line">{s.howTo}</p>
                </section>
              )}
              {logins && (s.status === "active" || s.status === "paused") && (
                <LoginSection
                  key={`login-${s.id}`}
                  current={s.login}
                  logins={logins}
                  canWork={canWork}
                  siteName={s.name}
                  siteUrl={s.url}
                  onLink={(id) => linkWeeklyLogin(clientId, s.id, id)}
                  onAdd={(login) => addWeeklyLogin(s.id, login)}
                />
              )}

              <Details key={s.id} site={s} clientId={clientId} canWork={canWork} />
              <p className="text-xs text-muted-foreground">Added {formatDay(s.createdAt)}.</p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-[13px]">{children}</dd>
    </div>
  )
}

function Details({
  site: s,
  clientId,
  canWork,
}: {
  site: WeeklySite
  clientId: string
  canWork: boolean
}) {
  const [form, setForm] = useState({
    spaceName: s.spaceName ?? "",
    postTypes: s.postTypes,
    rulesNote: s.rulesNote ?? "",
    notes: s.notes ?? "",
    gap: String(s.minGapDays),
    perWeek: String(s.maxPerWeek),
  })
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [pending, startTransition] = useTransition()
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  function save() {
    setErrors({})
    startTransition(async () => {
      const { gap, perWeek, ...rest } = form
      const r = await updateWeeklySite(clientId, {
        id: s.id,
        ...rest,
        minGapDays: gap.trim() === "" ? NaN : Number(gap),
        maxPerWeek: perWeek.trim() === "" ? NaN : Number(perWeek),
      })
      if (r.ok) toast.success("Saved.")
      else setErrors(r.fieldErrors ?? { form: r.error })
    })
  }

  return (
    <section className="flex flex-col gap-4" aria-label="Posting details">
      <Field data-invalid={Boolean(errors.postTypes) || undefined}>
        <FieldLabel id="weekly-edit-types">What to post</FieldLabel>
        <PostTypePicker
          labelledBy="weekly-edit-types"
          value={form.postTypes}
          onChange={(postTypes) => set({ postTypes })}
          disabled={!canWork}
        />
        {errors.postTypes && <FieldError>{errors.postTypes}</FieldError>}
      </Field>
      {s.spaceKey !== "" && (
        <Field data-invalid={Boolean(errors.spaceName) || undefined}>
          <FieldLabel htmlFor="weekly-edit-name">Name of the topic place</FieldLabel>
          <Input
            id="weekly-edit-name"
            value={form.spaceName}
            maxLength={160}
            disabled={!canWork}
            onChange={(e) => set({ spaceName: e.target.value })}
          />
          {errors.spaceName && <FieldError>{errors.spaceName}</FieldError>}
        </Field>
      )}
      <Field data-invalid={Boolean(errors.rulesNote) || undefined}>
        <FieldLabel htmlFor="weekly-edit-rules">The site&apos;s rules</FieldLabel>
        <Textarea
          id="weekly-edit-rules"
          value={form.rulesNote}
          rows={2}
          maxLength={1000}
          disabled={!canWork}
          onChange={(e) => set({ rulesNote: e.target.value })}
          placeholder={canWork ? "Links only in the weekly thread, no selling" : undefined}
        />
        {errors.rulesNote && <FieldError>{errors.rulesNote}</FieldError>}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field data-invalid={Boolean(errors.minGapDays) || undefined}>
          <FieldLabel htmlFor="weekly-edit-gap">Days between posts</FieldLabel>
          <Input
            id="weekly-edit-gap"
            inputMode="numeric"
            value={form.gap}
            disabled={!canWork}
            onChange={(e) => set({ gap: e.target.value })}
          />
          {errors.minGapDays && <FieldError>{errors.minGapDays}</FieldError>}
        </Field>
        <Field data-invalid={Boolean(errors.maxPerWeek) || undefined}>
          <FieldLabel htmlFor="weekly-edit-max">Most posts a week</FieldLabel>
          <Input
            id="weekly-edit-max"
            inputMode="numeric"
            value={form.perWeek}
            disabled={!canWork}
            onChange={(e) => set({ perWeek: e.target.value })}
          />
          {errors.maxPerWeek && <FieldError>{errors.maxPerWeek}</FieldError>}
        </Field>
      </div>
      <Field data-invalid={Boolean(errors.notes) || undefined}>
        <FieldLabel htmlFor="weekly-edit-notes">Notes</FieldLabel>
        <Textarea
          id="weekly-edit-notes"
          value={form.notes}
          rows={3}
          maxLength={2000}
          disabled={!canWork}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder={canWork ? "Never put passwords here." : undefined}
        />
        {errors.notes && <FieldError>{errors.notes}</FieldError>}
      </Field>
      {errors.form && <p className="text-sm text-danger">{errors.form}</p>}
      {canWork && (
        <Button variant="outline" className="self-start" onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save details"}
        </Button>
      )}
    </section>
  )
}
