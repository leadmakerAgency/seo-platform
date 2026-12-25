import { NextResponse } from "next/server"

import { purgeDueClients } from "@/features/clients/purge"
import { readZernioCosts } from "@/features/costs/zernio"
import { syncAll, type Db } from "@/features/connections/sync"
import { healWebhook } from "@/features/connections/webhook-health"
import { retryWebhookEvents } from "@/features/connections/webhooks"
import { reconcileContent } from "@/features/content/server"
import { hasZernioApiKey } from "@/lib/env.server"
import { requestOrigin } from "@/lib/origin"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

/**
 * Hourly health check, called by pg_cron (see migration 0012) with a bearer
 * token that only the database knows. Mirrors every client from Zernio in a
 * few API calls, retries failed webhook events and tidies up. Also runs the delete of clients
 * whose 7 days are up (docs/plans/client-delete.md), before the Zernio check: a client without
 * Zernio can still be deleted, and one with a profile fails and is retried.
 */
export async function POST(request: Request) {
  if (!hasSupabaseSecretKey()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 })
  }
  const token = /^Bearer\s+([A-Za-z0-9]{16,200})$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1]
  const db = createSupabaseAdminClient() as unknown as Db
  const { data: valid } = token
    ? await db.rpc("verify_zernio_cron_token", { p_token: token })
    : { data: false }
  if (!valid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const deleted = await purgeDueClients(db, { limit: 2 }).catch((error) => {
    console.error("[client-delete] purge failed", error)
    return null
  })

  // Spending warnings for admins (docs/plans/pricing/00-plan.md): each one at most once a month.
  const { data: costAlerts, error: alertError } = await db.rpc("cost_alerts_run")
  if (alertError) console.error("[costs] warnings failed", alertError.message)

  if (!hasZernioApiKey())
    return NextResponse.json({ ok: true, deleted, costAlerts, skipped: "ZERNIO_API_KEY is missing" })

  // Zernio's bill per client, once a day (free read-outs only).
  const costs = await readZernioCosts(db).catch((error) => {
    console.error("[costs] Zernio read failed", error)
    return null
  })

  const now = new Date().toISOString()
  const totals = await syncAll(db)
  // The webhook must send every event the app knows (new ones were missed before).
  const webhook = await healWebhook(await requestOrigin()).catch((error) => {
    console.error("[zernio] webhook check failed", error)
    return "failed" as const
  })
  const retried = await retryWebhookEvents(db)
  // Posts and articles whose time passed (missed webhooks; WordPress has none).
  const content = await reconcileContent(db).catch((error) => {
    console.error("[content] reconcile failed", error)
    return null
  })
  await db
    .from("social_connect_attempts")
    .update({ status: "expired", completed_at: now })
    .eq("status", "pending")
    .lt("expires_at", now)
  await db
    .from("zernio_webhook_events")
    .delete()
    .lt("received_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())

  return NextResponse.json({ ok: true, ...totals, retriedEvents: retried, webhook, content, deleted, costAlerts, costs })
}
