"use client"

import { GitCompareArrows } from "@/components/icons"
import { useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { moveLinkKind } from "../actions"

/** "Move to Weekly" / "Move to One-time", for a place the search sorted into the wrong tab. */
export function MoveKindButton({
  from,
  id,
  size,
  onMoved,
}: {
  /** The list the row is in: the shared One-time list, the AI Search list, or Weekly. */
  from: "onetime" | "ai" | "weekly"
  id: string
  size?: "sm"
  onMoved?: () => void
}) {
  const [pending, startTransition] = useTransition()
  const to = from === "weekly" ? "One-time" : "Weekly"
  return (
    <Button
      size={size}
      variant="ghost"
      disabled={pending}
      title={
        from === "weekly"
          ? "For a site where you only get listed once"
          : "For a site where you can post something new again and again"
      }
      onClick={() =>
        startTransition(async () => {
          const r = await moveLinkKind(from, id)
          if (!r.ok) {
            toast.error(r.error)
            return
          }
          toast.success(`Moved to ${to}.`)
          onMoved?.()
        })
      }
    >
      <GitCompareArrows /> Move to {to}
    </Button>
  )
}
