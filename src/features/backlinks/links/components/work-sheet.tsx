"use client"

import { ArrowRight, ArrowUpRight, Check, Copy, Pencil, Sparkles, Trash2, TriangleAlert, Undo2 } from "@/components/icons"
import { useRef, useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { CopyButton, formatPlainDay } from "../../manual/components/bits"
import { LoginSection } from "../../manual/components/login-section"
import type { LoginOption } from "../../manual/queries"
import {
  addWeeklyLogin,
  deleteWeeklyPost,
  linkWeeklyLogin,
  moveWeeklyPosts,
  saveWeeklyPost,
  suggestPostText,
  type WeeklyPostInput,
} from "../actions"
import { POST_STATUS_META, POST_TYPE_LABELS } from "../constants"
import { nextWeekOf } from "../plan"
import { anchorIn, articleWords, isArticle, lengthLabel, MAX_DRAFT, withLink, wordRange } from "../post-text"
import type { WeeklyPost, WeeklySite } from "../queries"
import { timingWarnings, weekLabel, weekStart } from "../week"
import { PostImagePicker } from "./post-image"

/**
 * One line of the week, worked from top to bottom: open the site, copy the text, paste the live
 * link. What the line is (site, type, who, when) is changed under "Edit the line" (PostSheet).
 */
export function WorkSheet({
  post: p,
  clientId,
  today,
  posts,
  site,
  logins,
  memberId,
  canWork,
  onEdit,
  onClose,
}: {
  post: WeeklyPost
  clientId: string
  today: string
  posts: WeeklyPost[]
  site: WeeklySite | null
  logins: LoginOption[]
  memberId: string
  canWork: boolean
  onEdit: () => void
  onClose: () => void
}) {
  const isAnswer = p.type === "qa_submission"
  const [draft, setDraft] = useState(p.draft ?? "")
  const [anchor, setAnchor] = useState(p.anchor ?? "")
  const [question, setQuestion] = useState(isAnswer ? (p.brief ?? "") : "")
  const [liveUrl, setLiveUrl] = useState(p.liveUrl ?? "")
  const [liveOn, setLiveOn] = useState(p.liveOn ?? "")
  const [minutes, setMinutes] = useState(p.minutes ? String(p.minutes) : "")
  const notes = p.draftNotes
  const [before, setBefore] = useState<{ draft: string; anchor: string } | null>(null)
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({})
  const [removing, setRemoving] = useState(false)
  const [writing, setWriting] = useState(false)
  const [pending, startTransition] = useTransition()
  const busy = pending || writing
  /** The save that runs when you leave a box. Every other save waits for it, so an older text never lands last. */
  const autosave = useRef<Promise<unknown>>(Promise.resolve())

  const done = p.status === "live" || p.status === "gone"
  const open = p.status === "planned" || p.status === "doing"
  const waits = site && open ? timingWarnings(site, p.weekStart, posts, p.id) : []
  const missing = anchor.trim() !== "" && draft.trim() !== "" && !anchorIn(draft, anchor)
  const asked = isArticle(p.type) ? (wordRange(site?.rulesNote) ?? wordRange(site?.howTo)) : null
  const moveTo = nextWeekOf(p.weekStart, weekStart(today))
  const withImage = p.type === "image_sharing" || p.mediaId !== null

  const minutesValue = minutes.trim() ? Number(minutes) : null

  const textFields = (): WeeklyPostInput => ({
    draft,
    anchor,
    ...(p.draft ? {} : draft.trim() ? { draftBy: "team" as const } : {}),
    ...(isAnswer ? { brief: question } : {}),
  })
  const textChanged =
    draft.trim() !== (p.draft ?? "") || anchor.trim() !== (p.anchor ?? "") || (isAnswer && question.trim() !== (p.brief ?? ""))

  function save(patch: WeeklyPostInput, message: string | null, close = false) {
    setErrors({})
    startTransition(async () => {
      await autosave.current
      const r = await saveWeeklyPost(clientId, { id: p.id, ...patch })
      if (!r.ok) {
        // A refused live link comes back without a field name.
        setErrors(r.fieldErrors ?? (/link/i.test(r.error) ? { liveUrl: r.error } : { form: r.error }))
        return
      }
      if (message) toast.success(message)
      if (close) onClose()
    })
  }

  /** The text is saved when you leave a box, so copying it and going to the site never loses a change. */
  const saveText = () => {
    if (!canWork || !textChanged || busy) return
    const fields = textFields()
    // Not a transition: that would switch off the button whose click took the focus away.
    autosave.current = autosave.current.then(async () => {
      try {
        const r = await saveWeeklyPost(clientId, { id: p.id, ...fields })
        if (!r.ok) setErrors({ draft: r.error })
      } catch {
        setErrors({ draft: "The text wasn't saved. Check your connection and change it again." })
      }
    })
  }

  /** Opening the site is the start of the work, for the person who does this line. */
  function started() {
    if (canWork && p.status === "planned" && !busy && (!p.assignedTo || p.assignedTo.id === memberId))
      save({ status: "doing" }, null)
  }

  async function suggest() {
    setWriting(true)
    setErrors({})
    try {
      await autosave.current
      const r = await suggestPostText(clientId, p.id, isAnswer ? question.trim() || null : null)
      if (!r.ok) {
        setErrors({ draft: r.error })
        return
      }
      if (draft.trim()) setBefore({ draft, anchor })
      setDraft(r.data.text)
      setAnchor(r.data.anchor ?? "")
    } catch {
      setErrors({ draft: "The text couldn't be written. Try again." })
    } finally {
      setWriting(false)
    }
  }

  function remove() {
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

  function move() {
    startTransition(async () => {
      const r = await moveWeeklyPosts(clientId, [p.id], moveTo)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(`Moved to the week of ${weekLabel(moveTo)}.`)
      onClose()
    })
  }

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader className="border-b">
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusTag tone={POST_STATUS_META[p.status].tone}>{POST_STATUS_META[p.status].label}</StatusTag>
            {p.counted && <span className="text-xs text-muted-foreground">Counts for this client&apos;s month</span>}
          </div>
          <SheetTitle className="text-lg">{p.title || `${POST_TYPE_LABELS[p.type]} on ${p.siteName}`}</SheetTitle>
          <SheetDescription>
            {POST_TYPE_LABELS[p.type]} on {p.siteName}
            {" · "}
            {p.assignedTo?.name ?? "Nobody yet"}
            {p.dueOn && open && ` · due ${formatPlainDay(p.dueOn)}`}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-4 text-sm">
          {p.notes && (
            <p className="whitespace-pre-line text-muted-foreground">
              <span className="font-medium text-foreground">Notes: </span>
              {p.notes}
            </p>
          )}
          {!isAnswer && p.brief && (
            <p className="rounded-lg bg-muted px-3 py-2 whitespace-pre-line">
              <span className="font-medium">Instructions: </span>
              {p.brief}
            </p>
          )}

          <Step n={1} title="Open the site">
            {waits.map((w) => (
              <p key={w} className="flex items-start gap-1.5 text-[13px] text-warning">
                <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> {w}
              </p>
            ))}
            {site ? (
              <>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Button asChild variant="outline">
                    <a href={site.url} target="_blank" rel="noopener noreferrer nofollow" onClick={started}>
                      Open {site.name} <ArrowUpRight />
                    </a>
                  </Button>
                  {site.rulesUrl && (
                    <a
                      href={site.rulesUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-brand hover:underline"
                    >
                      Read its rules
                    </a>
                  )}
                </div>
                {site.rulesNote && <p>{site.rulesNote}</p>}
                {site.howTo && <p className="whitespace-pre-line text-muted-foreground">{site.howTo}</p>}
                {site.warnings && <p className="text-warning">{site.warnings}</p>}
                {!site.rulesNote && !site.rulesUrl && (
                  <p className="text-muted-foreground">We don&apos;t have this site&apos;s rules. Read them there before you post.</p>
                )}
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
              </>
            ) : (
              <p className="text-muted-foreground">This line has no saved site. Pick one under &quot;Edit the line&quot;.</p>
            )}
          </Step>

          <Step n={2} title={withImage ? "Copy the text and the image" : "Copy the text"}>
            {isAnswer && (
              <Field>
                <FieldLabel htmlFor="work-question">The question you are answering</FieldLabel>
                <Textarea
                  id="work-question"
                  value={question}
                  rows={2}
                  maxLength={1000}
                  onChange={(e) => setQuestion(e.target.value)}
                  onBlur={saveText}
                  placeholder="Find a real question on the site and paste it here"
                  disabled={!canWork || writing}
                />
              </Field>
            )}
            <Field data-invalid={Boolean(errors.draft) || undefined}>
              <FieldLabel htmlFor="work-draft">Text</FieldLabel>
              <Textarea
                id="work-draft"
                value={draft}
                rows={draft.length > 700 ? 14 : 7}
                maxLength={MAX_DRAFT}
                className="max-h-96"
                onChange={(e) => setDraft(e.target.value)}
                onBlur={saveText}
                placeholder="Suggest a text, or write your own. New words for every site, as someone from the business."
                disabled={!canWork || writing}
              />
              {isArticle(p.type) && draft.trim() && (
                <p className="text-[13px] text-muted-foreground tabular-nums">
                  {articleWords(draft).toLocaleString("en-US")} words{asked && ` · the site asks for ${lengthLabel(asked)}`}
                </p>
              )}
              {errors.draft && <FieldError>{errors.draft}</FieldError>}
            </Field>
            {notes.length > 0 && (
              <div className="flex flex-col items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning">
                <ul className="flex flex-col gap-1" aria-label="Look at this before posting">
                  {notes.map((n) => (
                    <li key={n} className="flex items-start gap-1.5">
                      <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> {n}
                    </li>
                  ))}
                </ul>
                {canWork && (
                  <Button size="sm" variant="outline" onClick={() => save({ draftNote: "" }, null)} disabled={busy}>
                    I checked this
                  </Button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {draft.trim() && <CopyWithLink text={draft.trim()} anchor={anchor} url={p.targetUrl} />}
              {canWork && !done && (
                <Button
                  variant={draft.trim() ? "ghost" : "default"}
                  onClick={() => void suggest()}
                  disabled={busy || (isAnswer && !question.trim())}
                >
                  <Sparkles /> {writing ? "Writing…" : draft.trim() ? "Suggest another" : "Suggest a text"}
                </Button>
              )}
              {before && !writing && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setDraft(before.draft)
                    setAnchor(before.anchor)
                    setBefore(null)
                    save({ draft: before.draft, anchor: before.anchor, draftNote: "" }, "The earlier text is back.")
                  }}
                  disabled={busy}
                >
                  <Undo2 /> Earlier text
                </Button>
              )}
            </div>
            {draft.trim() && canWork && !done && (
              <p className="text-[13px] text-muted-foreground">
                Read it before you post: is every word true, and does it follow the site&apos;s rules?
              </p>
            )}

            <dl className="flex flex-col divide-y rounded-lg border">
              {/* Before there is a text, the title is only the instruction. An answer has none. */}
              {!isAnswer && p.draft && <CopyRow label="Title" value={p.title} what="the title" />}
              <CopyRow label="Page to link to" value={p.targetUrl} what="the page address" />
              <div className="flex items-center gap-2 px-3 py-1.5">
                <dt className="w-28 shrink-0 text-[13px] text-muted-foreground">
                  <label htmlFor="work-anchor">Words to link</label>
                </dt>
                <dd className="flex min-w-0 flex-1 items-center gap-1">
                  <Input
                    id="work-anchor"
                    value={anchor}
                    maxLength={200}
                    onChange={(e) => setAnchor(e.target.value)}
                    onBlur={saveText}
                    placeholder="Words from the text"
                    className="h-7"
                    disabled={!canWork || writing}
                  />
                  <CopyButton value={anchor} label="the words to link" />
                </dd>
              </div>
            </dl>
            {draft.trim() && !anchor.trim() && p.targetUrl && (
              <p className="text-[13px] text-muted-foreground">No words to link, so the text is copied without the address.</p>
            )}
            {missing && <p className="text-[13px] text-warning">These words aren&apos;t in the text, so the address goes at the end.</p>}
            {withImage && (
              <PostImagePicker
                clientId={clientId}
                value={p.mediaId}
                onChange={(id) => save({ mediaId: id }, null)}
                disabled={!canWork || busy}
              />
            )}
          </Step>

          <Step n={3} title={done ? "The live link" : "Post it, then paste the live link"}>
            <Field data-invalid={Boolean(errors.liveUrl) || undefined}>
              <FieldLabel htmlFor="work-live" className="sr-only">
                Live link
              </FieldLabel>
              <Input
                id="work-live"
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="The address of the post itself"
                disabled={!canWork}
              />
              {errors.liveUrl && <FieldError>{errors.liveUrl}</FieldError>}
            </Field>
            {done && (
              <Field data-invalid={Boolean(errors.liveOn) || undefined}>
                <FieldLabel htmlFor="work-live-on">Live on</FieldLabel>
                <Input
                  id="work-live-on"
                  type="date"
                  max={today}
                  value={liveOn}
                  onChange={(e) => setLiveOn(e.target.value)}
                  className="sm:w-44"
                  disabled={!canWork}
                />
                {errors.liveOn && <FieldError>{errors.liveOn}</FieldError>}
              </Field>
            )}
            <Field data-invalid={Boolean(errors.minutes) || undefined}>
              <FieldLabel htmlFor="work-minutes">Minutes it took (optional)</FieldLabel>
              <Input
                id="work-minutes"
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="sm:w-44"
                disabled={!canWork}
              />
              {errors.minutes ? (
                <FieldError>{errors.minutes}</FieldError>
              ) : (
                <p className="text-[13px] text-muted-foreground">From opening the site to pasting the link. It shows what a link costs us.</p>
              )}
            </Field>
            {canWork && (
              <div className="flex flex-wrap gap-2">
                {p.status !== "live" ? (
                  <Button
                    onClick={() =>
                      save(
                        { ...(textChanged ? textFields() : {}), liveUrl, liveOn: p.status === "gone" ? liveOn : "", minutes: minutesValue, status: "live" },
                        "Done. The link is live and counts for the month.",
                        true,
                      )
                    }
                    disabled={busy || !liveUrl.trim()}
                  >
                    <Check /> Done
                  </Button>
                ) : (
                  <>
                    <Button
                      onClick={() => save({ liveUrl, liveOn, minutes: minutesValue, status: "live" }, "Saved.")}
                      disabled={busy || (liveUrl.trim() === (p.liveUrl ?? "") && liveOn === (p.liveOn ?? "") && minutesValue === p.minutes)}
                    >
                      Save
                    </Button>
                    <Button variant="outline" onClick={() => save({ status: "gone" }, "Marked as gone.")} disabled={busy}>
                      The link is gone
                    </Button>
                  </>
                )}
              </div>
            )}
          </Step>
          {errors.form && <p className="text-danger">{errors.form}</p>}
        </div>

        {canWork && (
          <SheetFooter className="flex-row flex-wrap items-center gap-2 border-t">
            {removing ? (
              <>
                <span className="text-[13px]">{p.counted ? "Delete it? It stops counting." : "Delete this line?"}</span>
                <Button size="sm" variant="destructive" onClick={remove} disabled={busy}>
                  Delete
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRemoving(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={onEdit} disabled={busy}>
                  <Pencil /> Edit the line
                </Button>
                {open && (
                  <>
                    <Button variant="ghost" onClick={move} disabled={busy}>
                      <ArrowRight /> {moveTo === weekStart(today) ? "Move to this week" : "Move to next week"}
                    </Button>
                    <Button variant="ghost" onClick={() => save({ status: "skipped" }, "Skipped.", true)} disabled={busy}>
                      Skip
                    </Button>
                  </>
                )}
                {p.status === "skipped" && (
                  <Button variant="ghost" onClick={() => save({ status: "planned" }, "Back on the list.")} disabled={busy}>
                    Plan it again
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => setRemoving(true)}
                  aria-label="Delete this line"
                >
                  <Trash2 />
                </Button>
              </>
            )}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h3 className="flex items-center gap-2 font-semibold">
        <span className="grid size-5 place-items-center rounded-full bg-brand-soft text-xs text-brand tabular-nums" aria-hidden>
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  )
}

function CopyRow({ label, value, what }: { label: string; value: string | null; what: string }) {
  if (!value) return null
  return (
    <div className="flex items-center gap-2 px-3 py-1.5">
      <dt className="w-28 shrink-0 text-[13px] text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center justify-between gap-1">
        <span className="truncate" title={value}>
          {value}
        </span>
        <CopyButton value={value} label={what} />
      </dd>
    </div>
  )
}

/** One copy for both kinds of editor: linked words where formatting works, the address at the end where it doesn't. */
function CopyWithLink({ text, anchor, url }: { text: string; anchor: string; url: string | null }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      onClick={async () => {
        const both = withLink(text, anchor, url)
        try {
          if (typeof ClipboardItem === "undefined") await navigator.clipboard.writeText(both.plain)
          else
            await navigator.clipboard.write([
              new ClipboardItem({
                "text/html": new Blob([both.html], { type: "text/html" }),
                "text/plain": new Blob([both.plain], { type: "text/plain" }),
              }),
            ])
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } catch {
          toast.error("Couldn't copy. Select the text instead.")
        }
      }}
    >
      {done ? <Check /> : <Copy />} {done ? "Copied" : url && anchor.trim() ? "Copy text with the link" : "Copy text"}
    </Button>
  )
}
