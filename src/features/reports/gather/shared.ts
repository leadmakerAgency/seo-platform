import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { addDays, addMonths, daysInMonth } from "@/lib/dates"
import type { Database } from "@/lib/supabase/database.types"

export type Db = SupabaseClient<Database>

/** The report month's dates. Phoenix is UTC−7 all year (no daylight saving). */
export type MonthRange = {
  month: string
  /** First and last day, YYYY-MM-DD. */
  from: string
  to: string
  /** The month as instants: [startTs, endTs). */
  startTs: string
  endTs: string
  prev: { from: string; to: string; startTs: string; endTs: string }
}

const PHOENIX_OFFSET = "T07:00:00.000Z"

export function monthRange(month: string): MonthRange {
  const next = addMonths(month, 1)
  const prevMonth = addMonths(month, -1)
  return {
    month,
    from: month,
    to: addDays(month, daysInMonth(month) - 1),
    startTs: `${month}${PHOENIX_OFFSET}`,
    endTs: `${next}${PHOENIX_OFFSET}`,
    prev: {
      from: prevMonth,
      to: addDays(prevMonth, daysInMonth(prevMonth) - 1),
      startTs: `${prevMonth}${PHOENIX_OFFSET}`,
      endTs: `${month}${PHOENIX_OFFSET}`,
    },
  }
}

/** The Monday of the week containing a YYYY-MM-DD date. */
export function weekStart(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = Sunday
  return addDays(iso, dow === 0 ? -6 : 1 - dow)
}

/** A timestamp's day in Phoenix time. */
export function phoenixDay(ts: string): string {
  return new Date(Date.parse(ts) - 7 * 3_600_000).toISOString().slice(0, 10)
}

export const round = (v: number | null | undefined, digits = 1): number | null =>
  v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits

/** Plain words for an error the team sees (never shown to the client). */
export function reason(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 300) || "Something went wrong."
}

export const PLATFORM_LABELS: Record<string, string> = {
  googlebusiness: "Google Business Profile",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  twitter: "X",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
  threads: "Threads",
  bluesky: "Bluesky",
  reddit: "Reddit",
  telegram: "Telegram",
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return null
  }
}
