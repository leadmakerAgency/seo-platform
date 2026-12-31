import Link from "next/link"
import type { ReactNode } from "react"

import { Lock, type IconComponent } from "@/components/icons"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * Section tabs: the bar of large cards at the top of a page whose sections each swap the whole
 * page (Rankings, Backlinks, AI visibility, Content, On-page SEO, Reviews, Tasks). See
 * docs/design-system.md, "Section tabs". A tinted track holds equal cards: an icon standing
 * alone, the name in the heading font with an optional count, and a one-line description once
 * there is room. The selected card is a dark surface (`--tab-active`) with a lavender icon,
 * and a lavender count chip. Small filters and view toggles inside a panel
 * are not section tabs: they stay the small segmented tabs.
 *
 * A tab is a link (`href`, server-rendered so every section has its own URL) or a button
 * (`onClick`, for client views that filter in place). `locked` shows it greyed with a lock and
 * the reason as its title, and it can't be opened.
 */

export type SectionTab<K extends string = string> = {
  key: K
  label: string
  /** Shorter name for narrow screens; defaults to `label`. */
  short?: string
  /** One plain line on what the section holds. */
  description: string
  icon: IconComponent
  /** Draws the icon instead of `icon` (e.g. the Shockwave bolt). */
  renderIcon?: (active: boolean) => ReactNode
  href?: string
  onClick?: () => void
  count?: number
  /** Read after the count by screen readers, e.g. "keywords". */
  countLabel?: string
  /** Why the tab can't be opened yet; set to lock it. */
  locked?: string
  /** A hairline before the tab, for one that isn't the same kind of thing as the others. */
  apart?: boolean
}

/**
 * Container-query steps by how many tabs share the row: fewer tabs get the side-by-side
 * layout, the full name and the description sooner. Written out in full so Tailwind sees them.
 */
const LAYOUT = {
  // 1–3 tabs
  s: {
    item: "@lg:flex-row @lg:items-center @lg:gap-3 @lg:px-4 @lg:py-3 @lg:text-left",
    text: "@lg:items-start",
    icon: "@lg:size-6",
    title: "@lg:text-[15px]",
    short: "@lg:hidden",
    full: "@lg:inline",
    count: "@lg:inline-flex",
    caption: "@2xl:block",
  },
  // 4 tabs
  m: {
    item: "@xl:flex-row @xl:items-center @xl:gap-3 @xl:px-4 @xl:py-3 @xl:text-left",
    text: "@xl:items-start",
    icon: "@xl:size-6",
    title: "@xl:text-[15px]",
    short: "@3xl:hidden",
    full: "@3xl:inline",
    count: "@xl:inline-flex",
    caption: "@4xl:block",
  },
  // 5 tabs
  l: {
    item: "@3xl:flex-row @3xl:items-center @3xl:gap-3 @3xl:px-4 @3xl:py-3 @3xl:text-left",
    text: "@3xl:items-start",
    icon: "@3xl:size-6",
    title: "@3xl:text-[15px]",
    short: "@4xl:hidden",
    full: "@4xl:inline",
    count: "@3xl:inline-flex",
    caption: "@5xl:block",
  },
  // 6 or more: too narrow to sit side by side, so the icon stays on top and the text aligns left.
  xl: {
    item: "@5xl:items-start @5xl:px-3.5 @5xl:py-3 @5xl:text-left",
    text: "@5xl:items-start",
    icon: "@5xl:size-6",
    title: "@5xl:text-[15px]",
    short: "@4xl:hidden",
    full: "@4xl:inline",
    count: "@4xl:inline-flex",
    caption: "@5xl:block",
  },
} as const

const layoutFor = (n: number) =>
  n <= 3 ? LAYOUT.s : n === 4 ? LAYOUT.m : n === 5 ? LAYOUT.l : LAYOUT.xl

export function SectionTabs<K extends string>({
  label,
  tabs,
  active,
  className,
}: {
  /** Accessible name of the bar, e.g. "Rankings sections". */
  label: string
  tabs: SectionTab<K>[]
  active: K | null
  className?: string
}) {
  const l = layoutFor(tabs.length)
  return (
    <nav aria-label={label} className={cn("@container", className)}>
      <ul className="grid [scrollbar-width:none] auto-cols-[minmax(4.75rem,1fr)] grid-flow-col gap-1 overflow-x-auto rounded-xl border bg-muted/70 p-1 [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          const on = tab.key === active && !tab.locked
          const Icon = tab.icon
          const className = cn(
            "group/tab relative flex h-full w-full flex-col items-center gap-1.5 rounded-lg px-1.5 py-2.5 text-center outline-none transition-colors",
            "focus-visible:ring-2 focus-visible:ring-ring/70",
            l.item,
            on
              ? cn(
                  "bg-tab-active text-tab-active-foreground shadow-xs",
                  // Inset ring, so it never replaces the focus ring.
                  "dark:inset-ring-1 dark:inset-ring-tab-active-accent/20",
                )
              : tab.locked
                ? "cursor-not-allowed text-muted-foreground opacity-60"
                : "cursor-pointer text-muted-foreground hover:bg-card hover:text-foreground",
          )
          const short = tab.short ?? tab.label
          const inner = (
            <>
              {tab.renderIcon ? (
                tab.renderIcon(on)
              ) : (
                <Icon
                  aria-hidden
                  className={cn("size-5 shrink-0", l.icon, on && "text-tab-active-accent")}
                />
              )}
              <span className={cn("flex max-w-full min-w-0 flex-col items-center gap-0.5", l.text)}>
                <span
                  className={cn(
                    "flex max-w-full items-center gap-1.5 font-heading text-[13px] leading-5 font-semibold",
                    l.title,
                  )}
                >
                  <span className={cn("truncate", l.short)}>{short}</span>
                  <span className={cn("hidden truncate", l.full)}>{tab.label}</span>
                  {tab.locked && (
                    <Lock
                      className={cn("size-3.5 shrink-0", tab.apart && "hidden @sm:block")}
                      aria-hidden
                    />
                  )}
                  {tab.count !== undefined && !tab.locked && (
                    <span
                      className={cn(
                        "hidden h-5 items-center rounded-sm px-1.5 font-sans text-xs font-medium tabular-nums",
                        l.count,
                        on
                          ? "bg-tab-active-accent text-tab-active"
                          : "bg-card ring-1 ring-border group-hover/tab:bg-muted",
                      )}
                    >
                      {formatNumber(tab.count)}
                      {tab.countLabel && <span className="sr-only"> {tab.countLabel}</span>}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "hidden text-xs leading-4 font-normal text-pretty",
                    l.caption,
                    on ? "text-tab-active-caption" : "text-muted-foreground",
                  )}
                >
                  {tab.description}
                </span>
              </span>
            </>
          )

          return (
            <li key={tab.key} className={cn("min-w-0", tab.apart && "ml-1 border-l pl-1.5")}>
              {tab.locked ? (
                <span role="link" aria-disabled="true" title={tab.locked} className={className}>
                  {inner}
                  <span className="sr-only"> (locked: {tab.locked})</span>
                </span>
              ) : tab.href ? (
                <Link
                  href={tab.href}
                  scroll={false}
                  aria-current={on ? "page" : undefined}
                  className={className}
                >
                  {inner}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={tab.onClick}
                  aria-current={on ? "true" : undefined}
                  className={className}
                >
                  {inner}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
