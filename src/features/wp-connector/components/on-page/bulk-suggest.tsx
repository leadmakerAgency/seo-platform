"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { Loader2 } from "@/components/icons"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { updateWpPageSeo } from "../../actions"
import type { PageSuggestions } from "../../ai"
import { suggestWpSeo } from "../../on-page-actions"
import { CountChip, descriptionLimits, titleLimits } from "./bits"

type Row = {
  page: PageSuggestions
  pick: number
  title: string
  description: string
  accepted: boolean
  result: "saved" | "conflict" | "failed" | null
  message: string | null
}

/**
 * Bulk "Suggest with AI": suggestions for the selected pages, reviewed in one list. Accepted
 * rows are sent one at a time (each its own change, with Undo), with progress and a list of
 * what didn't go through.
 */
export function BulkSuggest({
  open,
  onOpenChange,
  connectionId,
  wpIds,
  canTitle,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  connectionId: string
  wpIds: number[]
  /** The SEO plugin has a title field (the description is always there). */
  canTitle: boolean
  onDone: () => void
}) {
  const router = useRouter()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const started = useRef(false)

  useEffect(() => {
    if (!open || started.current) return
    started.current = true
    void suggestWpSeo(connectionId, wpIds).then((r) => {
      if (!r.ok) {
        setError(r.error)
        setRows([])
        return
      }
      setRows(
        r.data.pages.map((p) => ({
          page: p,
          pick: 0,
          title: p.suggestions[0]?.title ?? "",
          description: p.suggestions[0]?.description ?? "",
          accepted: p.suggestions.length > 0,
          result: null,
          message: p.error,
        })),
      )
    })
  }, [open, connectionId, wpIds])

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => (rs ? rs.map((r, j) => (j === i ? { ...r, ...patch } : r)) : rs))

  const accepted = (rows ?? []).filter((r) => r.accepted && r.result !== "saved")

  const apply = async () => {
    if (!rows) return
    setApplying(true)
    setDone(0)
    setTotal(rows.filter((r) => r.accepted && r.result !== "saved").length)
    let saved = 0
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (!r.accepted || r.result === "saved") continue
      const fields = canTitle
        ? { title: r.title, description: r.description }
        : { description: r.description }
      const res = await updateWpPageSeo(connectionId, r.page.wpId, fields)
      if (!res.ok) update(i, { result: "failed", message: res.error })
      else if (res.data.status === "conflict")
        update(i, {
          result: "conflict",
          message: "Changed on the site since the last read. Open the page to check it.",
        })
      else {
        update(i, { result: "saved", message: null })
        saved++
      }
      setDone((d) => d + 1)
    }
    setApplying(false)
    toast.success(`Saved ${saved} ${saved === 1 ? "page" : "pages"} to the site.`)
    router.refresh()
    onDone()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !applying && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            Suggestions for {wpIds.length} {wpIds.length === 1 ? "page" : "pages"}
          </DialogTitle>
          <DialogDescription>
            Check each one, edit it if needed, untick what you don&apos;t want, then save. Each page
            is saved as its own change and can be undone.
          </DialogDescription>
        </DialogHeader>

        {rows === null ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Reading the pages and writing suggestions. This takes about a minute for 20 pages.
          </p>
        ) : error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {rows.map((r, i) => (
              <li key={r.page.wpId} className="flex flex-col gap-2 p-3">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-[var(--primary)]"
                    checked={r.accepted}
                    disabled={!r.page.suggestions.length || applying || r.result === "saved"}
                    onChange={(e) => update(i, { accepted: e.target.checked })}
                  />
                  <span className="min-w-0">
                    <span className="font-medium">{r.page.title || `Page ${r.page.wpId}`}</span>
                    {r.page.keyword && (
                      <span className="text-muted-foreground"> · {r.page.keyword}</span>
                    )}
                    {r.result === "saved" && <span className="text-success"> · Saved</span>}
                  </span>
                </label>
                {r.message && <p className="text-[13px] text-muted-foreground">{r.message}</p>}
                {r.page.suggestions.length > 0 && (
                  <div className="flex flex-col gap-2 pl-6">
                    {r.page.suggestions.length > 1 && (
                      <div className="flex gap-1" role="radiogroup" aria-label="Option">
                        {r.page.suggestions.map((s, k) => (
                          <Button
                            key={k}
                            size="xs"
                            variant={r.pick === k ? "default" : "outline"}
                            role="radio"
                            aria-checked={r.pick === k}
                            disabled={applying || r.result === "saved"}
                            onClick={() =>
                              update(i, { pick: k, title: s.title, description: s.description })
                            }
                          >
                            Option {k + 1}
                          </Button>
                        ))}
                      </div>
                    )}
                    {canTitle && (
                      <div className="flex items-center gap-2">
                        <Input
                          aria-label="SEO title"
                          value={r.title}
                          disabled={applying || r.result === "saved"}
                          onChange={(e) => update(i, { title: e.target.value })}
                        />
                        <CountChip value={r.title} {...titleLimits} className="shrink-0" />
                      </div>
                    )}
                    <div className="flex items-start gap-2">
                      <Textarea
                        aria-label="Meta description"
                        rows={2}
                        value={r.description}
                        disabled={applying || r.result === "saved"}
                        onChange={(e) => update(i, { description: e.target.value })}
                      />
                      <CountChip
                        value={r.description}
                        {...descriptionLimits}
                        className="shrink-0 pt-2"
                      />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {applying && <Progress value={total ? (done / total) * 100 : 100} />}

        <DialogFooter>
          <Button variant="ghost" disabled={applying} onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button disabled={!rows || applying || accepted.length === 0} onClick={apply}>
            {applying && <Loader2 className="animate-spin" aria-hidden />}
            {applying
              ? `Saving ${Math.min(done + 1, total)} of ${total}…`
              : `Save ${accepted.length} to the site`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
