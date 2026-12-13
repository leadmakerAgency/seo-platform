import { Hand, Search } from "@/components/icons"

import { ShockwaveMark } from "@/components/brand/logo"
import { SectionTabs } from "@/components/common/section-tabs"
import { cn } from "@/lib/utils"

/**
 * The three ways to find backlinks for a client, at the top of the Backlinks page (?mode=…).
 * They switch the whole page, so they use the shared section tabs
 * (`@/components/common/section-tabs`). Server-rendered links, so each mode has its own URL and
 * the back button works.
 */

export const MODES = ["standard", "ai", "manual"] as const
export type Mode = (typeof MODES)[number]

export const isMode = (v: unknown): v is Mode =>
  typeof v === "string" && (MODES as readonly string[]).includes(v)

export const MODE_META: Record<
  Mode,
  { label: string; short: string; caption: string; soon?: boolean }
> = {
  standard: {
    label: "Standard Search",
    short: "Standard",
    caption: "Searches built from the brief and your places",
  },
  ai: {
    label: "Shockwave AI Search",
    short: "Shockwave AI",
    caption: "AI finds and vets places for the client",
  },
  manual: {
    label: "Manual Search",
    short: "Manual",
    caption: "Pick trusted sites and track every listing to Live",
  },
}

/** Link to a mode; Standard Search keeps the plain page URL. */
export const modeHref = (base: string, mode: Mode) =>
  mode === "standard" ? base : `${base}?mode=${mode}`

/** Icons stand on their own (no tile). The AI mode uses the Shockwave bolt, in colour when active. */
function AiModeIcon({ active }: { active: boolean }) {
  return (
    <ShockwaveMark
      className={cn(
        "h-5 shrink-0 transition-[filter,opacity] @lg:h-6",
        !active && "opacity-60 grayscale group-hover/tab:opacity-100 group-hover/tab:grayscale-0",
      )}
    />
  )
}

/** `locked`: the backlink setup isn't complete, so the modes show a lock and can't be opened. */
export function ModeTabs({
  base,
  mode,
  locked = false,
}: {
  base: string
  mode: Mode
  locked?: boolean
}) {
  return (
    <SectionTabs
      label="How to find backlinks"
      active={mode}
      className={cn(locked && "select-none")}
      tabs={MODES.map((m) => ({
        key: m,
        label: MODE_META[m].label,
        short: MODE_META[m].short,
        description: MODE_META[m].caption,
        icon: m === "manual" ? Hand : Search,
        renderIcon: m === "ai" ? (active: boolean) => <AiModeIcon active={active} /> : undefined,
        href: modeHref(base, m),
        locked: locked ? "Finish the backlink setup first" : undefined,
      }))}
    />
  )
}
