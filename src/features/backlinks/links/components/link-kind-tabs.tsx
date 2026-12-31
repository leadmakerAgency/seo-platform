import Link from "next/link"

import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { linksHref, type Mode } from "../../components/mode-tabs"
import { LINK_KINDS, LINKS_META, type LinksKind } from "../constants"

/**
 * One-time and Weekly, under each of the three searches (?links=…). The small segmented tabs, so
 * they read as a filter inside the search and not as a second row of sections. Server-rendered
 * links, like the search tabs.
 */
export function LinkKindTabs({
  base,
  mode,
  links,
  counts,
}: {
  base: string
  mode: Mode
  links: LinksKind
  counts: Record<LinksKind, number>
}) {
  const what = (k: LinksKind) =>
    mode !== "manual" ? "to review" : k === "onetime" ? "open listings" : "sites to post on"
  return (
    <nav aria-label="Kind of backlink" className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <ul className="inline-flex rounded-lg border bg-card p-0.5">
        {LINK_KINDS.map((k) => {
          const on = k === links
          return (
            <li key={k}>
              <Link
                href={linksHref(base, mode, k)}
                scroll={false}
                aria-current={on ? "page" : undefined}
                title={LINKS_META[k].caption}
                className={cn(
                  "inline-flex h-8 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/35",
                  on
                    ? "bg-foreground text-background dark:bg-muted dark:text-foreground dark:inset-ring-1 dark:inset-ring-input"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {LINKS_META[k].label}
                <span
                  className={cn(
                    "rounded-sm px-1.5 text-xs leading-5 tabular-nums",
                    on ? "bg-background/20 dark:bg-background/60" : "bg-muted",
                  )}
                >
                  {formatNumber(counts[k])}
                  <span className="sr-only"> {what(k)}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="text-[13px] text-muted-foreground">{LINKS_META[links].caption}</p>
    </nav>
  )
}
