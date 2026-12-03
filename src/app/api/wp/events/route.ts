import { createHash } from "node:crypto"

import { after, NextResponse, type NextRequest } from "next/server"

import {
  checkWpConnection,
  factsFrom,
  loadConnection,
  withinRateLimit,
} from "@/features/wp-connector/server"
import { syncConnection } from "@/features/wp-connector/sync"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { EVENTS_PATH, HEADERS, verifySigned } from "@/lib/wp-connector/sign"
import { siteHost } from "@/lib/wp-connector/site"

/**
 * POST /api/wp/events — signed notices from a connected site (docs/plans/wp-connector/03):
 *   activated / deactivated   the plugin was switched on / off
 *   disconnected              the site admin clicked Disconnect (the plugin already forgot its secret)
 *   scopes_changed            the admin changed what LeadMaker may do
 *   updated                   the plugin was updated to a new version
 *   update_signature_failed   an update package failed the signature check (phase 10)
 * Signed with the connection's secret, like our requests to the site. Unknown events, and
 * events from another address than the connected site (a staging copy): 204.
 */

const fixed401 = () => NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 })

export async function POST(request: NextRequest) {
  const raw = await request.text()
  if (raw.length > 64_000) return new NextResponse(null, { status: 413 })
  if (!hasSupabaseSecretKey()) return new NextResponse(null, { status: 503 })
  const admin = createSupabaseAdminClient() as unknown as Db
  if (!(await withinRateLimit(admin, "events", request.headers, 120, 900)))
    return new NextResponse(null, { status: 429 })

  const connectionId = request.headers.get(HEADERS.connection) ?? ""
  if (!/^[0-9a-f-]{36}$/i.test(connectionId)) return fixed401()
  const conn = await loadConnection(admin, connectionId)
  if (!conn?.secret) return fixed401()

  const v = verifySigned({
    secret: conn.secret,
    method: "POST",
    path: EVENTS_PATH,
    body: raw,
    timestamp: request.headers.get(HEADERS.timestamp),
    nonce: request.headers.get(HEADERS.nonce),
    signature: request.headers.get(HEADERS.signature),
  })
  if (!v.ok) return fixed401()
  // A nonce is accepted once (best effort: the timestamp window already limits replays to 5 minutes).
  const nonceKey = createHash("sha256").update(`wp:nonce:${connectionId}:${v.nonce}`).digest("hex")
  const { data: fresh } = await admin.rpc("hit_rate_limit", {
    p_key: nonceKey,
    p_limit: 1,
    p_window_seconds: 3600,
  })
  if (fresh === false) return fixed401()

  let body: { event?: unknown; data?: unknown; site?: unknown }
  try {
    body = JSON.parse(raw) as typeof body
  } catch {
    return new NextResponse(null, { status: 400 })
  }
  const event = typeof body.event === "string" ? body.event : ""
  // A copy of the site (a staging clone) keeps the connection's secret until it is connected
  // again. Its events are about the copy, not the site we know: ignore them.
  const from = typeof body.site === "string" ? siteHost(body.site) : null
  const known = [siteHost(conn.row.home_url), siteHost(conn.row.site_url)].filter(Boolean)
  if (from && !known.includes(from)) return new NextResponse(null, { status: 204 })
  const facts = factsFrom(body.data)

  switch (event) {
    case "deactivated":
      await admin.rpc("wp_set_status", {
        p_id: connectionId,
        p_status: "needs_attention",
        p_error:
          "The LeadMaker Connector plugin was deactivated on the site. Ask the client to activate it again.",
        p: facts,
      })
      break
    case "disconnected":
      await admin.rpc("wp_set_status", {
        p_id: connectionId,
        p_status: "removed",
        p_error: "Disconnected in WordPress",
        p: {},
      })
      break
    case "update_signature_failed":
      await admin.rpc("wp_set_status", {
        p_id: connectionId,
        p_status: "needs_attention",
        p_error:
          "A plugin update was refused because its signature didn't match. Check the release.",
        p: facts,
      })
      break
    case "activated":
    case "updated":
    case "scopes_changed":
      // Record what the plugin says now, then confirm the connection still works.
      await admin.rpc("wp_set_status", {
        p_id: connectionId,
        p_status: conn.row.status,
        p_error: conn.row.last_error ?? "",
        p: facts,
      })
      after(async () => {
        try {
          // Let the plugin's own request finish first (single-threaded hosts serve one at a time).
          await new Promise((resolve) => setTimeout(resolve, 3_000))
          const check = await checkWpConnection(admin, connectionId)
          if (check.connected)
            await syncConnection(admin, connectionId, {
              want: "incremental",
              minGapMs: 0,
              maxMs: 30_000,
            })
        } catch (e) {
          console.error("[wp-connector] check after event failed", e)
        }
      })
      break
    default:
      return new NextResponse(null, { status: 204 })
  }
  return NextResponse.json({ ok: true })
}
