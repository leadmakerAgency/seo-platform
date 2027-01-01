"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Bot, CornerUpLeft, ExternalLink, Pencil, Trash2 } from "@/components/icons"
import { StatusTag } from "@/components/common/status"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { formatDate, formatRelative, initials } from "@/lib/format"
import { draftReviewReply, postReviewReply, removeReviewReply, saveReviewDraft } from "../actions"
import { PLATFORM_LABEL, replyRules } from "../constants"
import type { ReviewItem } from "../queries"
import { Stars } from "./bits"

/**
 * One review with its reply. Review text is untrusted: it is only ever rendered as text.
 * Replies are drafted (by a person or Claude), then posted by a person.
 */
export function ReviewCard({
  review,
  canReply,
  nowIso,
}: {
  review: ReviewItem
  canReply: boolean
  nowIso: string
}) {
  const now = new Date(nowIso)
  const [text, setText] = useState(review.draftText ?? "")
  const [editing, setEditing] = useState(Boolean(review.draftText) && !review.hasReply)
  const [busy, setBusy] = useState<null | "ai" | "save" | "post" | "remove">(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [confirmPost, setConfirmPost] = useState(false)
  const [, startTransition] = useTransition()

  const name =
    review.anonymous || !review.reviewerName
      ? `A ${PLATFORM_LABEL[review.platform] ?? ""} user`.replace("  ", " ")
      : review.reviewerName
  const replyable = canReply && !review.deleted
  const rules = replyRules(review.platform, review.hasReply)
  const posting = review.posting || busy === "post" || busy === "remove"

  function run(kind: NonNullable<typeof busy>, fn: () => Promise<void>) {
    setBusy(kind)
    startTransition(async () => {
      try {
        await fn()
      } finally {
        setBusy(null)
      }
    })
  }

  const writeWithAi = () =>
    run("ai", async () => {
      const r = await draftReviewReply(review.id)
      if (!r.ok) return void toast.error(r.error)
      setText(r.data.text)
      setEditing(true)
    })

  const saveDraft = () =>
    run("save", async () => {
      const r = await saveReviewDraft(review.id, text)
      if (!r.ok) toast.error(r.error)
      else toast.success(text.trim() ? "Draft saved" : "Draft cleared")
    })

  const post = () =>
    run("post", async () => {
      setConfirmPost(false)
      const r = await postReviewReply(review.id, text, review.hasReply ? review.replyText : null)
      if (!r.ok) return void toast.error(r.error)
      toast.success(review.hasReply ? "Reply updated" : "Reply posted")
      setEditing(false)
      setText("")
    })

  const remove = () =>
    run("remove", async () => {
      setConfirmRemove(false)
      const r = await removeReviewReply(review.id)
      if (!r.ok) toast.error(r.error)
      else toast.success("Reply removed")
    })

  return (
    <article className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground"
          >
            {initials(name)}
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">{name}</span>
            <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              {review.rating != null ? (
                <Stars rating={review.rating} />
              ) : review.recommendation != null ? (
                <span className="text-foreground">
                  {review.recommendation ? "Recommends" : "Doesn't recommend"}
                </span>
              ) : null}
              <span>{PLATFORM_LABEL[review.platform] ?? review.platform}</span>
              <span title={formatDate(review.postedAt)}>
                {formatRelative(review.postedAt, now)}
              </span>
              {review.editedAt && <span>edited</span>}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {review.deleted ? (
            <StatusTag tone="neutral">
              Removed from {PLATFORM_LABEL[review.platform] ?? "the platform"}
            </StatusTag>
          ) : review.hasReply ? (
            <StatusTag tone="success">Replied</StatusTag>
          ) : review.rating != null && review.rating <= 3 ? (
            <StatusTag tone="danger">Needs a reply</StatusTag>
          ) : (
            <StatusTag tone="warning">No reply yet</StatusTag>
          )}
        </div>
      </header>

      {review.body ? (
        <p className="max-w-[80ch] text-sm leading-relaxed break-words whitespace-pre-wrap">
          {review.body}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Rating only, no text.</p>
      )}

      {review.photos.length > 0 && (
        <div className="flex flex-wrap gap-3 text-xs">
          {review.photos.slice(0, 6).map((url, i) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-brand underline-offset-4 hover:underline"
            >
              Photo {i + 1}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          ))}
        </div>
      )}

      {review.hasReply && review.replyText && !editing && (
        <div className="flex flex-col gap-1.5 border-l-2 pl-3">
          <span className="text-xs text-muted-foreground">
            Reply from the business
            {review.repliedBy && ` · posted by ${review.repliedBy}`}
            {review.replyAt && ` · ${formatRelative(review.replyAt, now)}`}
          </span>
          <p className="max-w-[80ch] text-sm break-words whitespace-pre-wrap">{review.replyText}</p>
          {replyable && (
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={posting}
                onClick={() => {
                  setText(review.replyText ?? "")
                  setEditing(true)
                }}
              >
                <Pencil />
                Edit reply
              </Button>
              {rules.canRemove && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  disabled={posting}
                  onClick={() => setConfirmRemove(true)}
                >
                  <Trash2 />
                  {busy === "remove" ? "Removing…" : "Remove reply"}
                </Button>
              )}
              {rules.removeHint && (
                <span className="text-xs text-muted-foreground">{rules.removeHint}</span>
              )}
            </div>
          )}
        </div>
      )}

      {review.replyError && !posting && (
        <p className="text-sm text-danger">
          The last try didn&apos;t go through: {review.replyError}
        </p>
      )}

      {replyable && !editing && !review.hasReply && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <CornerUpLeft />
            Reply
          </Button>
          <Button variant="ghost" size="sm" disabled={busy !== null} onClick={writeWithAi}>
            <Bot />
            {busy === "ai" ? "Writing…" : "Draft with AI"}
          </Button>
        </div>
      )}

      {replyable && editing && (
        <div className="flex flex-col gap-2 rounded-lg border bg-background p-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`reply-${review.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              {review.hasReply
                ? "Edit the public reply"
                : "Reply (posted publicly under the review)"}
            </label>
            {review.draftSource === "ai" && text === review.draftText && (
              <StatusTag tone="brand">AI draft, check before posting</StatusTag>
            )}
            {review.draftSource === "team" && text === review.draftText && review.draftBy && (
              <span className="text-xs text-muted-foreground">Draft by {review.draftBy}</span>
            )}
          </div>
          <Textarea
            id={`reply-${review.id}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={4000}
            disabled={posting}
            className="bg-card"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={busy !== null || posting}
                onClick={writeWithAi}
              >
                <Bot />
                {busy === "ai" ? "Writing…" : text.trim() ? "Rewrite with AI" : "Draft with AI"}
              </Button>
              {!review.hasReply && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null || posting || text === (review.draftText ?? "")}
                  onClick={saveDraft}
                >
                  {busy === "save" ? "Saving…" : "Save draft"}
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={posting}
                onClick={() => {
                  setEditing(false)
                  setText(review.draftText ?? "")
                }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={posting || busy !== null || text.trim().length < 2}
                onClick={() => setConfirmPost(true)}
              >
                {posting ? "Posting…" : review.hasReply ? "Update reply" : "Post reply"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <AlertDialog open={confirmPost} onOpenChange={setConfirmPost}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{rules.confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              It appears publicly under {name}&apos;s review, as the business.
              {rules.confirmNote && ` ${rules.confirmNote}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={post}>{rules.confirmButton}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the reply?</AlertDialogTitle>
            <AlertDialogDescription>
              The business&apos;s public reply comes off{" "}
              {PLATFORM_LABEL[review.platform] ?? "the platform"}. The review stays. You can write a
              new reply afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove}>
              Remove reply
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  )
}
