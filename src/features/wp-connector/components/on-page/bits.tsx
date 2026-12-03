"use client"

import { useMemo } from "react"

import { StatusTag } from "@/components/common/status"
import { cn } from "@/lib/utils"
import { ISSUE_INFO, LIMITS, type IssueCode } from "../../issues"
import { chars, SERP, truncateToWidth } from "../../seo-suggest"

/** "54/60": a field's length against Google's rough limit, coloured when it's off. */
export function CountChip({
  value,
  min,
  max,
  className,
}: {
  value: string | null | undefined
  min: number
  max: number
  className?: string
}) {
  const n = value ? chars(value) : 0
  const tone =
    n === 0
      ? "text-muted-foreground"
      : n > max
        ? "text-danger"
        : n < min
          ? "text-warning"
          : "text-success"
  return (
    <span className={cn("text-xs tabular-nums", tone, className)} aria-label={`${n} characters`}>
      {n}/{max}
    </span>
  )
}

export const titleLimits = { min: LIMITS.titleMin, max: LIMITS.titleMax }
export const descriptionLimits = { min: LIMITS.descriptionMin, max: LIMITS.descriptionMax }

const SEVERITY_TONE = { critical: "danger", warning: "warning", info: "neutral" } as const

/** Short names for the table. */
export const ISSUE_SHORT: Record<IssueCode, string> = {
  missing_title: "No title",
  missing_description: "No description",
  title_long: "Title long",
  title_short: "Title short",
  description_long: "Description long",
  description_short: "Description short",
  duplicate_title: "Duplicate title",
  duplicate_description: "Duplicate description",
  noindex_important: "Hidden from Google",
  thin_content: "Thin content",
  no_focus_keyword: "No focus keyword",
}

export function IssueTags({ issues, max = 3 }: { issues: IssueCode[]; max?: number }) {
  if (!issues.length) return <span className="text-xs text-muted-foreground">None</span>
  const order = { critical: 0, warning: 1, info: 2 }
  const sorted = [...issues].sort(
    (a, b) => order[ISSUE_INFO[a]?.severity ?? "info"] - order[ISSUE_INFO[b]?.severity ?? "info"],
  )
  return (
    <span className="flex flex-wrap gap-1">
      {sorted.slice(0, max).map((i) => (
        <StatusTag key={i} tone={SEVERITY_TONE[ISSUE_INFO[i]?.severity ?? "info"]} dot={false}>
          {ISSUE_SHORT[i] ?? i}
        </StatusTag>
      ))}
      {sorted.length > max && (
        <span className="text-xs text-muted-foreground">+{sorted.length - max}</span>
      )}
    </span>
  )
}

let canvas: HTMLCanvasElement | null = null
function measurer(font: string) {
  if (typeof document === "undefined") return (s: string) => s.length * 8
  canvas ??= document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) return (s: string) => s.length * 8
  return (s: string) => {
    ctx.font = font
    return ctx.measureText(s).width
  }
}

/**
 * How the page could look in Google's desktop results. Google cuts by width, not characters,
 * so the text is measured in the same font; Google may also rewrite it.
 */
export function SerpPreview({
  title,
  description,
  url,
  fallbackTitle,
}: {
  title: string
  description: string
  url: string | null
  fallbackTitle: string
}) {
  const t = useMemo(
    () => truncateToWidth(title || fallbackTitle, SERP.titlePx, measurer(SERP.titleFont)),
    [title, fallbackTitle],
  )
  const d = useMemo(
    () => truncateToWidth(description, SERP.descriptionPx, measurer(SERP.descriptionFont)),
    [description],
  )
  let crumb = url ?? ""
  try {
    if (url) {
      const u = new URL(url)
      crumb = [u.host, ...u.pathname.split("/").filter(Boolean)].join(" › ")
    }
  } catch {
    // keep the raw address
  }
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4" aria-label="Google preview">
      <p className="truncate text-xs text-muted-foreground">{crumb}</p>
      <p className="text-[18px] leading-6 text-brand" style={{ fontFamily: "Arial, sans-serif" }}>
        {t.text}
      </p>
      <p
        className="text-[13px] leading-5 text-muted-foreground"
        style={{ fontFamily: "Arial, sans-serif" }}
      >
        {d.text || "Google picks text from the page when there is no meta description."}
      </p>
      {(t.cut || d.cut) && (
        <p className="pt-1 text-xs text-warning">
          {t.cut && d.cut
            ? "The title and the description are"
            : t.cut
              ? "The title is"
              : "The description is"}{" "}
          too wide for Google and would be cut.
        </p>
      )}
    </div>
  )
}
