"use client"

import { Check, ExternalLink, RefreshCw, Unlink } from "@/components/icons"
import { useState } from "react"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { checkView } from "../check-view"
import type { ReportLink } from "../sheet"

const when = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Phoenix" })

export type CheckActions = {
  onCheck: (l: ReportLink) => void
  onSeen: (l: ReportLink) => void
  onGone: (l: ReportLink) => void
}

/** What the link checker found, in a tag. Press it for the reason and what to do next. */
export function CheckState({ link, actions, disabled }: { link: ReportLink; actions: CheckActions | null; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const v = checkView(link)
  const then = (run: (l: ReportLink) => void) => () => {
    setOpen(false)
    run(link)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="flex flex-col items-start gap-0.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
        aria-label={`Check of ${link.siteName}: ${v.label}${v.hidden ? ", hidden from Google" : ""}`}
      >
        <StatusTag tone={v.tone}>{v.label}</StatusTag>
        {v.hidden && <span className="text-xs text-warning">Hidden from Google</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3.5">
        <div className="flex flex-col gap-1.5">
          <p className="font-medium">{v.label}</p>
          <p className="text-[13px] text-muted-foreground">{v.means}</p>
          {v.hidden && (
            <p className="text-[13px] text-muted-foreground">
              The page asks Google not to list it, so the link helps visitors but not rankings.
            </p>
          )}
        </div>
        {!link.gone && link.checkedAt && (
          <div className="flex flex-col gap-1 border-t pt-2.5 text-[13px]">
            {link.checkNote && <p className="break-words">{link.checkNote}</p>}
            <p className="text-xs text-muted-foreground">Checked {when.format(new Date(link.checkedAt))}</p>
            {link.confirmedAt && (
              <p className="text-xs text-muted-foreground">Seen by a person {when.format(new Date(link.confirmedAt))}</p>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant={v.needsLook ? "default" : "outline"}>
            <a href={link.url} target="_blank" rel="noopener noreferrer nofollow">
              <ExternalLink /> Open the link
            </a>
          </Button>
          {actions && !link.gone && (
            <>
              {v.needsLook && (
                <>
                  <Button size="sm" variant="outline" disabled={disabled} onClick={then(actions.onSeen)}>
                    <Check /> The link is there
                  </Button>
                  <Button size="sm" variant="outline" disabled={disabled} onClick={then(actions.onGone)}>
                    <Unlink /> It&apos;s gone
                  </Button>
                </>
              )}
              <Button size="sm" variant="outline" disabled={disabled} onClick={then(actions.onCheck)}>
                <RefreshCw /> Check now
              </Button>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
