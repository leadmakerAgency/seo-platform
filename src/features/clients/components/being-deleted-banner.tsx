"use client"

import { LoaderCircle, RotateCcw, TriangleAlert } from "@/components/icons"
import { useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { formatDate } from "@/lib/format"

import { restoreClient } from "../delete-actions"

/**
 * On every page of a client marked for deletion (only admins can still open it).
 * docs/plans/client-delete.md.
 */
export function BeingDeletedBanner({
  clientId,
  name,
  deleteAfter,
  started,
  error,
}: {
  clientId: string
  name: string
  deleteAfter: string
  /** The 7 days are up (or Delete now): the purge is running or will retry. No Restore. */
  started: boolean
  error: string | null
}) {
  const [pending, start] = useTransition()

  return (
    <div className="flex flex-wrap items-start gap-3 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm" role="status">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {started ? `${name} is being deleted.` : `${name} will be deleted on ${formatDate(deleteAfter)}.`}
        </p>
        <p className="text-muted-foreground">
          {started
            ? error
              ? `The last try didn't finish: ${error} It's tried again in about a day.`
              : "This can take a few minutes. It can't be restored any more."
            : "It's hidden from everyone but admins and its automatic work has stopped. Restore it to keep it."}
        </p>
      </div>
      {!started && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await restoreClient(clientId)
              if (r.ok) toast.success(`${name} is restored, with its old stage.`)
              else toast.error(r.error)
            })
          }
        >
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <RotateCcw />}
          Restore
        </Button>
      )}
    </div>
  )
}
