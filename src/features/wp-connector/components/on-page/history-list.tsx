"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Undo2 } from "@/components/icons"
import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { formatRelative } from "@/lib/format"
import { undoWpChange } from "../../actions"
import type { OnPageChange } from "../../on-page"
import { SEO_FIELD_LABELS, type SeoField } from "../../seo-fields"

const STATUS: Record<
  OnPageChange["status"],
  { label: string; tone: "success" | "warning" | "danger" | "neutral" }
> = {
  applied: { label: "Saved", tone: "success" },
  pending: { label: "Sending", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
  conflict: { label: "Changed on the site", tone: "warning" },
}

/** Field names inside a sentence ("Changed the SEO title, the meta description"). */
const FIELD_WORDS: Record<string, string> = {
  title: "SEO title",
  description: "meta description",
  focus_keyword: "focus keyword",
  canonical: "canonical URL",
  noindex: "noindex",
}

const show = (v: unknown) =>
  v === true ? "on" : v === false ? "off" : typeof v === "string" && v ? v : "(empty)"

/** Each change: who, when, before → after, and Undo for saved ones not undone yet. */
export function HistoryList({
  changes,
  canUndo,
  showPage = false,
  onUndone,
}: {
  changes: OnPageChange[]
  canUndo: boolean
  showPage?: boolean
  /** After an Undo, with the values the page has again (the undone change's "before"). */
  onUndone?: (restored: Record<string, unknown> | null) => void
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState<string | null>(null)

  if (!changes.length) {
    return (
      <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
        No changes yet. Changes made here are listed with who made them, and can be undone.
      </div>
    )
  }

  const undo = (id: string) =>
    start(async () => {
      setBusy(id)
      const r = await undoWpChange(id)
      setBusy(null)
      if (!r.ok) toast.error(r.error)
      else if (r.data.status === "conflict")
        toast.warning(
          "Not undone: the page was changed on the site since. Check it before editing.",
        )
      else toast.success("Undone. The old values are back on the site.")
      const change = changes.find((c) => c.id === id)
      onUndone?.(r.ok && r.data.status === "applied" ? (change?.before ?? null) : null)
      router.refresh()
    })

  return (
    <ul className="divide-y rounded-lg border bg-card">
      {changes.map((c) => {
        const st = STATUS[c.status]
        return (
          <li key={c.id} className="flex flex-col gap-2 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {showPage && (
                <span className="font-medium">
                  {c.pageUrl ? (
                    <a
                      href={c.pageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {c.pageTitle || c.pageUrl}
                    </a>
                  ) : (
                    c.pageTitle || `Page ${c.wpId}`
                  )}
                </span>
              )}
              <span className="text-muted-foreground">
                {c.isUndo ? "Undo" : "Changed"}{" "}
                {c.fields.map((f) => FIELD_WORDS[f] ?? f).join(", ")}
                {" · "}
                {c.actor ?? "Someone"} · {formatRelative(c.createdAt)}
              </span>
              <StatusTag tone={st.tone}>{c.undone ? "Undone" : st.label}</StatusTag>
              {canUndo && c.status === "applied" && !c.undone && !c.isUndo && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  disabled={pending}
                  onClick={() => undo(c.id)}
                >
                  <Undo2 />
                  {busy === c.id ? "Undoing…" : "Undo"}
                </Button>
              )}
            </div>
            {c.status === "applied" && c.before && c.after && (
              <dl className="grid gap-1 text-[13px]">
                {c.fields.map((f) => (
                  <div key={f} className="grid gap-x-2 sm:grid-cols-[9rem_1fr]">
                    <dt className="text-muted-foreground">
                      {SEO_FIELD_LABELS[f as SeoField] ?? f}
                    </dt>
                    <dd className="min-w-0 break-words">
                      <span className="text-muted-foreground line-through">
                        {show(c.before?.[f])}
                      </span>
                      {" → "}
                      <span>{show(c.after?.[f])}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {c.error && c.status !== "applied" && (
              <p className="text-[13px] text-muted-foreground">{c.error}</p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
