import { after, NextResponse } from "next/server"

import { processReports } from "@/features/reports/process"
import { writeWaitingNotes } from "@/features/reports/weekly/ai"
import type { Db } from "@/features/reports/gather/shared"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

export const maxDuration = 60

/** Last month's drafts queued per run (cheap rows; the claim spreads the work out). */
const QUEUE_PER_RUN = 10
/** Reports made per run, after the response. Each takes up to about a minute (Zernio + Claude). */
const MAKE_PER_RUN = 3
/** Weekly reports whose note Claude writes per run; each takes a few seconds. */
const NOTES_PER_RUN = 10

/**
 * The monthly reports job, every 15 minutes from pg_cron (migration 0090) with a bearer token
 * only the database knows. Queues a draft of last month's report for each active client that
 * has none (report_queue_monthly; from the 1st, Phoenix time), then makes a few queued or
 * retried reports in the background. The owner and the admins get "report ready".
 * docs/plans/monthly-report/08-automation.md.
 *
 * On Mondays it also makes last week's weekly work reports (weekly_report_queue, 0139; plan 13,
 * Phase 10) and tells each manager once. Nothing is emailed to a client from here.
 */
export async function POST(request: Request) {
  if (!hasSupabaseSecretKey()) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const token = /^Bearer\s+([A-Za-z0-9]{16,200})$/.exec(request.headers.get("authorization") ?? "")?.[1]
  const db = createSupabaseAdminClient() as unknown as Db
  const { data: valid } = token ? await db.rpc("verify_reports_cron_token", { p_token: token }) : { data: false }
  if (!valid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: queued, error } = await db.rpc("report_queue_monthly", { p_limit: QUEUE_PER_RUN })
  if (error) console.error("[reports] queueing last month failed", error)
  const { data: weekly, error: weeklyError } = await db.rpc("weekly_report_queue")
  if (weeklyError) console.error("[weekly-report] making last week's drafts failed", weeklyError)

  // pg_net waits 30 seconds at most, so the reports are made after the response.
  after(async () => {
    try {
      await writeWaitingNotes(db, NOTES_PER_RUN)
    } catch (e) {
      console.error("[weekly-report] writing notes failed", e)
    }
    try {
      await processReports(db, MAKE_PER_RUN, null, 180_000)
    } catch (e) {
      console.error("[reports] cron run failed", e)
    }
  })
  return NextResponse.json({ ok: true, queued: queued ?? 0, weekly: weekly ?? 0 })
}
