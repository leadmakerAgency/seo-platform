import { after, NextResponse } from "next/server"

import { runKeywordPlacement } from "@/features/keyword-placement/scan"
import { runKeywordRoles } from "@/features/keyword-roles/job"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

export const maxDuration = 60

/** Reading is one request a second per site, so one call reads up to about 240 pages of a site. */
const BUDGET_MS = 270_000
/** Keyword roles (docs/plans/keyword-roles/00-plan.md, section 8) run first, within this. */
const ROLES_MS = 30_000

/**
 * The keyword placement job, every 10 minutes from pg_cron (migration 0114) with a bearer token
 * only the database knows: matches changed articles and keywords, then reads client pages that
 * are due. docs/plans/keyword-placement/00-plan.md, section 7. Free: no DataForSEO, no Claude.
 */
export async function POST(request: Request) {
  if (!hasSupabaseSecretKey()) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const token = /^Bearer\s+([A-Za-z0-9]{16,200})$/.exec(request.headers.get("authorization") ?? "")?.[1]
  const db = createSupabaseAdminClient() as unknown as Db
  const { data: valid } = token ? await db.rpc("verify_site_scan_cron_token", { p_token: token }) : { data: false }
  if (!valid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // pg_net waits 30 seconds at most, so the reading happens after the response.
  after(async () => {
    // Keyword roles first: quick, and they don't wait for slow sites.
    try {
      await runKeywordRoles(db, ROLES_MS)
    } catch (e) {
      console.error("[keyword-roles] cron run failed", e)
    }
    try {
      await runKeywordPlacement(db, BUDGET_MS - ROLES_MS)
    } catch (e) {
      console.error("[keyword-placement] cron run failed", e)
    }
  })
  return NextResponse.json({ ok: true })
}
