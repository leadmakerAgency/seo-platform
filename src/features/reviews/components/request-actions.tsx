"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Check, Copy, Ellipsis, RotateCw, X } from "@/components/icons"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cancelReviewRequest, retryReviewRequest } from "../actions"

/** Row menu on a request: copy the customer's link, cancel, send again. */
export function RequestActions({
  id,
  url,
  canCancel,
  canRetry,
  canWork,
}: {
  id: string
  url: string
  canCancel: boolean
  canRetry: boolean
  canWork: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Couldn't copy. Your browser blocked the clipboard.")
    }
  }

  function act(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    startTransition(async () => {
      const r = await fn()
      if (!r.ok) toast.error(r.error ?? "Something went wrong.")
      else toast.success(done)
    })
  }

  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Copy the customer's link"
        title="Copy the customer's link"
        onClick={copy}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
      {canWork && (canCancel || canRetry) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More" disabled={pending}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canRetry && (
              <DropdownMenuItem onSelect={() => act(() => retryReviewRequest(id), "Sending again")}>
                <RotateCw />
                Send again
              </DropdownMenuItem>
            )}
            {canCancel && (
              <DropdownMenuItem
                onSelect={() => act(() => cancelReviewRequest(id), "Request cancelled")}
              >
                <X />
                Cancel request
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}
