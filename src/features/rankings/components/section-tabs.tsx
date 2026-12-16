import { Globe, Lightbulb, ListChecks, Radar, Settings2, type IconComponent } from "@/components/icons"

import { SectionTabs } from "@/components/common/section-tabs"

/**
 * The sections of a client's Rankings page (?tab=…), in the shared section tabs
 * (`@/components/common/section-tabs`). Server-rendered links, so every section has its own URL.
 */

export type RankingsTab = "keywords" | "now" | "site" | "research" | "settings"

const META: Record<RankingsTab, { label: string; short: string; caption: string; icon: IconComponent }> = {
  keywords: { label: "Keywords", short: "Keywords", caption: "Checked on Google, Maps and Bing every week", icon: ListChecks },
  now: { label: "Ranking now", short: "Now", caption: "Everything the site already shows up for", icon: Radar },
  site: { label: "On the site", short: "On site", caption: "Which pages have which keywords", icon: Globe },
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
    <SectionTabs
      label="Rankings sections"
      active={active}
      tabs={tabs.map(({ id, count }) => ({
        key: id,
        label: META[id].label,
        short: META[id].short,
        description: META[id].caption,
        icon: META[id].icon,
        href: `${base}?tab=${id}${id === "settings" || id === "site" ? "" : keep}`,
        count,
        countLabel: id === "research" ? "suggested swaps" : "keywords",
      }))}
    />
  )
}
