import { NextResponse, type NextRequest } from "next/server"

import { codeMessage } from "@/features/wp-connector/messages"
import { withinRateLimit } from "@/features/wp-connector/server"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { normalizeCode } from "@/lib/wp-connector/site"

/**
 * GET /api/wp/connect/preview?code=LMC-XXXX-XXXX — called by the plugin before the admin clicks
 * Approve, to show "Connect this site to LeadMaker for {client}?". Shows the client's name and the
 * site the code was made for, nothing else. Doesn't use the code up. Rate limited per IP.
 */
export async function GET(request: NextRequest) {
  const noStore = { "cache-control": "no-store" }
  if (!hasSupabaseSecretKey())
    return NextResponse.json(
      { ok: false, reason: "unavailable" },
      { status: 503, headers: noStore },
    )
  const admin = createSupabaseAdminClient() as unknown as Db
  if (!(await withinRateLimit(admin, "preview", request.headers, 30, 900))) {
    return NextResponse.json(
      { ok: false, reason: "rate_limited", message: codeMessage("rate_limited") },
      { status: 429, headers: noStore },
    )
  }
  const code = normalizeCode(request.nextUrl.searchParams.get("code"))
  if (!code) {
    return NextResponse.json(
      { ok: false, reason: "invalid", message: codeMessage("invalid") },
      { status: 404, headers: noStore },
    )
  }

  const { data } = await admin.rpc("wp_connect_preview", { p_code: code })
  const r = (data ?? {}) as { ok?: boolean; reason?: string; client_name?: string; site?: string }
  if (!r.ok) {
    return NextResponse.json(
      { ok: false, reason: r.reason ?? "invalid", message: codeMessage(r.reason) },
      { status: 404, headers: noStore },
    )
  }
  return NextResponse.json(
    { ok: true, client_name: r.client_name ?? "", site: r.site ?? "" },
    { headers: noStore },
  )
}
