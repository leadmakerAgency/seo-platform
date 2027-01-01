"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { RefreshCw } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { syncReviewsNow } from "../actions"

/** Reads the client's reviews from Google and Facebook (through Zernio) now. */
export function SyncButton({ clientId }: { clientId: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const r = await syncReviewsNow(clientId)
          if (!r.ok) return void toast.error(r.error)
          const { inserted, updated, problem } = r.data
          if (problem) return void toast.warning(problem)
          toast.success(
            inserted
              ? `${inserted} new ${inserted === 1 ? "review" : "reviews"}`
              : updated
                ? "Reviews are up to date"
                : "No new reviews",
          )
        })
      }
    >
      <RefreshCw className={pending ? "animate-spin" : undefined} />
      {pending ? "Checking…" : "Check for reviews"}
    </Button>
  )
}
