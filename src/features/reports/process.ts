import "server-only"

import { after } from "next/server"

import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import type { Json } from "@/lib/supabase/database.types"

import { writeNarrative } from "./ai"
import { gatherReport } from "./gather"
import { type Db, reason } from "./gather/shared"
import { REPORT_DATA_VERSION } from "./types"

/**
 * Makes claimed reports: gather the month (gather/), ask Claude for the text (ai.ts), store the
 * draft (report_store). Called right after Make report / Refresh (startReportsSoon) and by the
 * reports cron. A report whose text the team already edited keeps it; only the numbers change.
 */
export async function processReports(db: Db, max = 3, id: string | null = null, budgetMs = 240_000) {
  const started = Date.now()
  let done = 0
  for (let i = 0; i < max && Date.now() - started < budgetMs; i++) {
    const { data: claimed, error } = await db.rpc("report_claim", { p_limit: 1, p_id: id ?? undefined })
    if (error) throw new Error(`Could not claim a report: ${error.message}`)
    const job = claimed?.[0]
    if (!job) break
    try {
      const data = await gatherReport(db, job.client_id, job.month)
      let narrative: Json | null = null
      let aiError: string | null = null
      if (!job.keep_narrative) {
        const result = await writeNarrative(db, job.client_id, job.id, data)
        if (result.ok) narrative = result.narrative as unknown as Json
        else aiError = result.error
      }
      const { error: storeError } = await db.rpc("report_store", {
        p_id: job.id,
        p_data: data as unknown as Json,
        p_version: REPORT_DATA_VERSION,
        p_narrative: narrative as Json,
        p_ai_error: aiError as string, // null when Claude wrote the text
      })
      if (storeError) throw new Error(`Could not save the report: ${storeError.message}`)
      done++
    } catch (e) {
      console.error("[reports] making a report failed", job.id, e)
      await db.rpc("report_fail", { p_id: job.id, p_error: reason(e) })
    }
    if (id) break
  }
  return { done }
}

/** Starts making a report straight after the response, instead of waiting for the cron. */
export function startReportSoon(id: string) {
  if (!hasSupabaseSecretKey()) return
  try {
    after(async () => {
      try {
        await processReports(createSupabaseAdminClient(), 1, id)
      } catch (e) {
        console.error("[reports] background run failed", e)
      }
    })
  } catch (e) {
    console.error("[reports] could not schedule the report", e)
  }
}
