import { NextResponse } from "next/server"

import type { Db } from "@/features/connections/sync"
import { autoDraft } from "@/features/reviews/ai"
import { runReviewQueue } from "@/features/reviews/send"
import { dueReviewClients, syncClientReviews } from "@/features/reviews/sync"
import { hasZernioApiKey } from "@/lib/env.server"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

export const maxDuration = 60

/** Clients whose reviews are read from Zernio per run (webhooks bring new ones in between). */
const SYNC_PER_RUN = 5

/**
 * The reviews job, every 5 minutes from pg_cron (migration 0084) with a bearer token only the
 * database knows: sends due review requests, reminders and private-feedback emails, then reads
 * the reviews of a few clients not synced for 6 hours and drafts replies to new ones.
 * docs/plans/reviews/01-overview.md.
 */
export async function POST(request: Request) {
  if (!hasSupabaseSecretKey())
    return NextResponse.json({ error: "Not configured" }, { status: 503 })
  const token = /^Bearer\s+([A-Za-z0-9]{16,200})$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1]
  const db = createSupabaseAdminClient() as unknown as Db
  const { data: valid } = token
    ? await db.rpc("verify_reviews_cron_token", { p_token: token })
    : { data: false }
  if (!valid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const started = Date.now()
  const sends = await runReviewQueue(db, { budgetMs: 25_000 }).catch((error) => {
    console.error("[reviews] queue failed", error)
    return null
  })

  const synced: { clientId: string; inserted: number; drafted: number; error?: string }[] = []
  if (hasZernioApiKey()) {
    for (const clientId of await dueReviewClients(db, SYNC_PER_RUN)) {
      if (Date.now() - started > 45_000) break
      try {
        const result = await syncClientReviews(db, clientId)
        const drafted =
          result.fresh.length && Date.now() - started < 45_000
            ? await autoDraft(db, clientId, result.fresh)
            : 0
        synced.push({ clientId, inserted: result.inserted, drafted, error: result.problem })
      } catch (error) {
        synced.push({
          clientId,
          inserted: 0,
          drafted: 0,
          error: error instanceof Error ? error.message.slice(0, 200) : "failed",
        })
      }
    }
  }
  return NextResponse.json({ ok: true, sends, synced })
}
