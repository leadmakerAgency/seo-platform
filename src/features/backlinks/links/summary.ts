import "server-only"

import type { ClientStage } from "@/features/clients/constants"
import { createSupabaseServerClient } from "@/lib/supabase/server"

/**
 * One week and its month of a client's links, from weekly_links_summary (0137). The Backlinks page,
 * the Overview, the Dashboard and Weekly links all read this, so their numbers can't differ.
 */
export type WeeklySummary = {
  clientId: string
  slug: string
  name: string
  avatarPath: string | null
  stage: ClientStage
  weekStart: string
  target: number
  /** Live posts that count, in this week's list. */
  done: number
  /** Lines still to post. */
  planned: number
  onTopic: number
  behind: boolean
  workers: string[]
  /** Links of this week that were marked as gone. */
  gone: number
  /** Live links whose page was missing twice, of any week: a person has to look. */
  toCheck: number
  month: string
  monthTarget: number
  monthDone: number
  monthWeekly: number
  monthBehind: boolean
}

/** `clientIds` null: every client this person can see. `day`: another week or month than today's. */
export async function getWeeklySummary(clientIds: string[] | null, day?: string): Promise<WeeklySummary[]> {
  if (clientIds?.length === 0) return []
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("weekly_links_summary", {
    ...(clientIds ? { p_client_ids: clientIds } : {}),
    ...(day ? { p_day: day } : {}),
  })
  if (error) throw new Error(`Could not load the weekly links: ${error.message}`)
  return data.map((r) => ({
    clientId: r.client_id,
    slug: r.slug,
    name: r.name,
    avatarPath: r.avatar_path,
    stage: r.stage,
    weekStart: r.week_start,
    target: r.target,
    done: r.done,
    planned: r.planned,
    onTopic: r.on_topic,
    behind: r.behind,
    workers: r.workers,
    gone: r.gone,
    toCheck: r.to_check,
    month: r.month,
    monthTarget: r.month_target,
    monthDone: r.month_done,
    monthWeekly: r.month_weekly,
    monthBehind: r.month_status === "behind",
  }))
}
