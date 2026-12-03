import { NextResponse, type NextRequest } from "next/server"

import { liveReleases } from "@/features/wp-connector/releases"
import { withinRateLimit } from "@/features/wp-connector/server"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { cleanVersionParam, pickRelease, releaseForPlugin } from "@/lib/wp-connector/releases"

/**
 * GET /api/wp/plugin/info?version=&channel=&wp=&php= — the plugin's update check
 * (docs/plans/wp-connector/10-releases-updates.md). Answers with the newest release that runs
 * on the site's WordPress and PHP: its version, SHA-384 and signature. The plugin compares the
 * version with its own, downloads /api/wp/plugin/download?version=… and verifies the signature
 * with the public key built into it. Public and anonymous: no site address is sent or stored.
 */
export async function GET(request: NextRequest) {
  if (!hasSupabaseSecretKey())
    return NextResponse.json(
      { ok: false, reason: "unavailable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    )
  const admin = createSupabaseAdminClient() as unknown as Db
  if (!(await withinRateLimit(admin, "plugin-info", request.headers, 120, 900)))
    return NextResponse.json(
      { ok: false, reason: "rate_limited" },
      { status: 429, headers: { "cache-control": "no-store" } },
    )

  const params = request.nextUrl.searchParams
  const release = pickRelease(await liveReleases(admin), {
    channel: params.get("channel") === "beta" ? "beta" : "stable",
    wp: cleanVersionParam(params.get("wp")),
    php: cleanVersionParam(params.get("php")),
  })
  return NextResponse.json(
    { ok: true, release: release ? releaseForPlugin(release) : null },
    { headers: { "cache-control": "public, max-age=300" } },
  )
}
