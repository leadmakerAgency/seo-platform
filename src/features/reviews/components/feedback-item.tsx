"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { formatDate, formatRelative } from "@/lib/format"
import { handleReviewFeedback } from "../actions"
import type { FeedbackItem as Item } from "../queries"
import { Stars } from "./bits"

/** One piece of private feedback: what the customer said, how to reach them, and "handled". */
export function FeedbackItem({
  item,
  canWork,
  nowIso,
}: {
  item: Item
  canWork: boolean
  nowIso: string
}) {
  const now = new Date(nowIso)
  const [note, setNote] = useState(item.note ?? "")
  const [pending, startTransition] = useTransition()

  function save(handled: boolean) {
    startTransition(async () => {
      const r = await handleReviewFeedback(item.id, handled, note)
      if (!r.ok) toast.error(r.error)
      else toast.success(handled ? "Marked as handled" : "Moved back to open")
    })
  }

  return (
    <article className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{item.customerName}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <Stars rating={item.rating} />
            <span title={formatDate(item.feedbackAt)}>{formatRelative(item.feedbackAt, now)}</span>
            {item.jobNote && <span>Job: {item.jobNote}</span>}
          </span>
        </div>
        {item.handledAt ? (
          <StatusTag tone="success">
            Handled{item.handledBy ? ` by ${item.handledBy}` : ""}
          </StatusTag>
        ) : (
          <StatusTag tone="warning">Open</StatusTag>
        )}
      </header>

      <p className="max-w-[80ch] text-sm break-words whitespace-pre-wrap">{item.feedback}</p>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{item.contactOk ? "Happy to be contacted" : "Didn't ask to be contacted"}</span>
        {item.email && (
          <a
            className="text-brand underline-offset-4 hover:underline"
            href={`mailto:${item.email}`}
          >
            {item.email}
          </a>
        )}
        {item.phone && (
          <a className="text-brand underline-offset-4 hover:underline" href={`tel:${item.phone}`}>
            {item.phone}
          </a>
        )}
        {item.clickedGoogle && <span>Also went on to the public review page</span>}
      </div>

      {canWork ? (
        <div className="flex flex-col gap-2">
          <Textarea
            aria-label="What was done"
            placeholder="What was done (only the team sees this)"
            value={note}
            maxLength={500}
            rows={2}
            onChange={(e) => setNote(e.target.value)}
            className="bg-card"
          />
          <div className="flex gap-2">
            {item.handledAt ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending || note === (item.note ?? "")}
                  onClick={() => save(true)}
                >
                  Save note
                </Button>
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => save(false)}>
                  Reopen
                </Button>
              </>
            ) : (
              <Button size="sm" disabled={pending} onClick={() => save(true)}>
                {pending ? "Saving…" : "Mark as handled"}
              </Button>
            )}
          </div>
        </div>
      ) : (
        item.note && <p className="text-sm text-muted-foreground">Note: {item.note}</p>
      )}
    </article>
  )
}
