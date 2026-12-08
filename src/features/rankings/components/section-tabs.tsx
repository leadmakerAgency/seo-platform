import { Lightbulb, ListChecks, Radar, Settings2, type IconComponent } from "@/components/icons"
import Link from "next/link"

import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * The sections of a client's Rankings page (?tab=…). Each one swaps the whole page, so they use
 * the mode switcher (docs/design-system.md, "Mode switcher"; same look as the Backlinks modes):
 * a tinted track with equal segments, an icon standing alone, the name in the heading font, a
 * one-line caption from `md` up, and the active segment in solid ink (a raised segment with a
 * violet top edge in dark mode). Server-rendered links, so every section has its own URL.
 */

export type RankingsTab = "keywords" | "now" | "research" | "settings"

const META: Record<RankingsTab, { label: string; short: string; caption: string; icon: IconComponent }> = {
  keywords: { label: "Keywords", short: "Keywords", caption: "Checked on Google, Maps and Bing every week", icon: ListChecks },
  now: { label: "Ranking now", short: "Now", caption: "Everything the site already shows up for", icon: Radar },
  research: { label: "Find better keywords", short: "Better", caption: "Stronger keywords to swap in", icon: Lightbulb },
  settings: { label: "Settings", short: "Settings", caption: "Location, what we check and when", icon: Settings2 },
}

export function RankingsSectionTabs({
  base,
  active,
  tabs,
  keep = "",
}: {
  base: string
  active: RankingsTab
  tabs: { id: RankingsTab; count?: number }[]
  /** Query kept on the tabs that follow the location switcher (e.g. "&market=ca"). */
  keep?: string
}) {
  return (
    <nav aria-label="Rankings sections" className="@container">
      <ul
        className={cn(
          "grid gap-1 rounded-xl border bg-muted/70 p-1",
          tabs.length === 4 ? "grid-cols-4" : "grid-cols-3",
        )}
      >
        {tabs.map(({ id, count }) => {
          const meta = META[id]
          const Icon = meta.icon
          const on = id === active
          return (
            <li key={id} className="min-w-0">
              <Link
                href={`${base}?tab=${id}${id === "settings" ? "" : keep}`}
                scroll={false}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "group/tab relative flex h-full flex-col items-center gap-1.5 rounded-lg px-1.5 py-2.5 text-center outline-none transition-colors",
                  "@xl:flex-row @xl:items-center @xl:gap-3 @xl:px-4 @xl:py-3 @xl:text-left",
                  "focus-visible:ring-2 focus-visible:ring-ring/50",
                  on
                    ? cn(
                        "bg-foreground text-background",
                        // Dark: a white block on graphite is too loud; raise the segment instead.
                        "dark:bg-card dark:text-foreground dark:ring-1 dark:ring-input",
                        "dark:before:absolute dark:before:inset-x-4 dark:before:top-0 dark:before:h-0.5 dark:before:rounded-full dark:before:bg-primary",
                      )
                    : "text-muted-foreground hover:bg-card hover:text-foreground",
                )}
              >
                <Icon aria-hidden className="size-5 shrink-0 @xl:size-6" />
                <span className="flex min-w-0 flex-col items-center gap-0.5 @xl:items-start">
                  <span className="flex max-w-full items-center gap-1.5 font-heading text-[13px] leading-5 font-semibold @xl:text-[15px]">
                    <span className="truncate @3xl:hidden">{meta.short}</span>
                    <span className="hidden truncate @3xl:inline">{meta.label}</span>
                    {count !== undefined && (
                      <span
                        className={cn(
                          "hidden h-5 items-center rounded-sm px-1.5 font-sans text-xs font-medium tabular-nums @xl:inline-flex",
                          on ? "bg-background/20 dark:bg-muted" : "bg-card ring-1 ring-border group-hover/tab:bg-muted",
                        )}
                      >
                        {formatNumber(count)}
                        <span className="sr-only">{id === "research" ? " suggested swaps" : " keywords"}</span>
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "hidden text-xs leading-4 text-pretty @4xl:block",
                      on ? "text-background/70 dark:text-muted-foreground" : "text-muted-foreground",
                    )}
                  >
                    {meta.caption}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
