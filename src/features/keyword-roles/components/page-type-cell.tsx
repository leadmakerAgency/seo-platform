"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SITE_PAGE_TYPES, type SitePageType } from "@/lib/keyword-role/types"
import { cn } from "@/lib/utils"
import { setSitePageType } from "../actions"
import { PAGE_TYPE_LABEL } from "../constants"

const AUTO = "__auto"

/** What kind of page this is (Rankings → On the site). Managers can change it. */
export function PageTypeCell({
  pageId,
  type,
  manual,
  canManage,
}: {
  pageId: string
  type: SitePageType | null
  manual: boolean
  canManage: boolean
}) {
  const [pending, startTransition] = useTransition()
  const label = type ? PAGE_TYPE_LABEL[type] : "Not known yet"
  if (!canManage) return <span className={cn("text-[13px]", !type && "text-muted-foreground")}>{label}</span>
  return (
    <Select
      value={type ?? undefined}
      disabled={pending}
      onValueChange={(v) =>
        startTransition(async () => {
          const r = await setSitePageType(pageId, v === AUTO ? null : (v as SitePageType))
          if (!r.ok) toast.error(r.error)
          else toast.success(v === AUTO ? "The app decides the type again." : "Page type saved. Keyword roles are checked again.")
        })
      }
    >
      <SelectTrigger size="sm" aria-label="Page type" className="h-7 w-[118px] text-[13px]">
        <SelectValue placeholder="Not known yet" />
        {manual && <span className="sr-only">(set by hand)</span>}
      </SelectTrigger>
      <SelectContent>
        {SITE_PAGE_TYPES.map((t) => (
          <SelectItem key={t} value={t}>
            {PAGE_TYPE_LABEL[t]}
          </SelectItem>
        ))}
        {manual && <SelectItem value={AUTO}>Let the app decide</SelectItem>}
      </SelectContent>
    </Select>
  )
}
