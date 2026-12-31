"use client"

import { Ellipsis, type IconComponent } from "@/components/icons"
import type { ReactNode } from "react"

import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { relevanceBand } from "../links/constants"

/** Parts the backlink tables share, so One-time and Weekly read the same in every search. */

/** One sentence for each column, shown on its header. */
export const COLUMN_HELP = {
  whatToDo: "The step that gets the client onto this site.",
  whatToPost: "The kind of post that fits this place.",
  relevance: "How closely the site matches the client's topics, buyers and places.",
  strength: "How strong the site's own backlinks are, from 0 to 100.",
  cost: "Whether being listed there costs money.",
  verdict: "Whether this is a good place for this client to post again and again.",
} as const

export function HeadHelp({ help, children }: { help: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="cursor-help rounded-sm underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 font-normal">{help}</TooltipContent>
    </Tooltip>
  )
}

export function RelevanceTag({ fit }: { fit: number | null }) {
  const band = relevanceBand(fit)
  if (!band) return <span className="text-[13px] text-muted-foreground">Not checked</span>
  return <StatusTag tone={band.tone}>{band.label}</StatusTag>
}

export const RELEVANCE_FILTERS = ["High", "Medium", "Low"] as const

/** A small "Every …" filter; hidden when there is nothing to choose between. */
export function ListFilter<T extends string>({
  label,
  every,
  value,
  options,
  onChange,
  className = "w-44",
}: {
  label: string
  every: string
  value: T | "all"
  options: { value: T; label: string }[]
  onChange: (v: T | "all") => void
  className?: string
}) {
  if (options.length < 2 && value === "all") return null
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T | "all")}>
      <SelectTrigger size="sm" className={className} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{every}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export type RowAction = { label: string; icon: IconComponent; run: () => void }

/** The "…" at the end of a row: Approve, Reject, Move to the other tab. */
export function RowMenu({ name, actions, disabled }: { name: string; actions: RowAction[]; disabled?: boolean }) {
  if (actions.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon-sm" variant="ghost" disabled={disabled} aria-label={`Actions for ${name}`}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        {actions.map((a) => {
          const Icon = a.icon
          return (
            <DropdownMenuItem key={a.label} onSelect={a.run}>
              <Icon /> {a.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
