import { after, NextResponse, type NextRequest } from "next/server"
import { z } from "zod"

import { codeMessage } from "@/features/wp-connector/messages"
import { checkWpConnection, withinRateLimit } from "@/features/wp-connector/server"
import { syncConnection } from "@/features/wp-connector/sync"
import type { Db } from "@/lib/dataforseo/client"
import { getSupabaseUrl } from "@/lib/env"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { allowLocalSites, isCallableSiteUrl, normalizeCode } from "@/lib/wp-connector/site"

/**
 * POST /api/wp/connect — the plugin's half of connecting (docs/plans/wp-connector/03). The site
 * admin approved a one-time code in wp-admin; the plugin sends it with the site's facts. The code
 * is checked (one use, 30 minutes, tied to the site it was made for) and the response carries the
 * site's signing secret, once. After answering, Shockwave pings the site back through the
 * transports to learn which one works. Rate limited per IP.
 */

const url = z
  .string()
  .trim()
  .max(400)
  .regex(/^https?:\/\/\S+$/)
const short = (n: number) => z.string().trim().max(n)

const schema = z.object({
  code: z.string().max(40),
  site_key: z.string().regex(/^[a-f0-9]{32}$/),
  home_url: url,
  site_url: url.optional(),
  rest_url: url.optional(),
  ajax_url: url.optional(),
  wp_version: short(40).optional(),
  php_version: short(40).optional(),
  plugin_version: z.string().regex(/^[0-9][0-9A-Za-z.+-]{0,30}$/),
  seo_plugin: z.object({ slug: short(20), version: short(40).nullish() }).optional(),
  page_builder: short(40).nullish(),
  multisite: z.boolean().optional(),
  permalinks_pretty: z.boolean().optional(),
  scopes: z.array(short(40)).max(20).optional(),
  user: z.object({ id: z.number().int().positive(), login: short(100) }).optional(),
  detected: z.record(z.string(), z.unknown()).optional(),
})

export async function POST(request: NextRequest) {
  const noStore = { "cache-control": "no-store" }
  const fail = (reason: string, status: number, expected?: string) =>
    NextResponse.json(
      { ok: false, reason, message: codeMessage(reason, expected) },
      { status, headers: noStore },
    )

  if (!hasSupabaseSecretKey())
    return NextResponse.json(
      { ok: false, reason: "unavailable" },
      { status: 503, headers: noStore },
    )
  const raw = await request.text()
  if (raw.length > 100_000) return fail("facts", 413)
  const admin = createSupabaseAdminClient() as unknown as Db
  if (!(await withinRateLimit(admin, "connect", request.headers, 10, 900)))
    return fail("rate_limited", 429)

  let body: z.infer<typeof schema>
  try {
    body = schema.parse(JSON.parse(raw))
  } catch {
    return fail("facts", 400)
  }
  const code = normalizeCode(body.code)
  if (!code) return fail("invalid", 404)
  // Shockwave will call this address with the secret: it must be a public https site.
  if (!isCallableSiteUrl(body.home_url.replace(/\/+$/, ""), allowLocalSites()))
    return fail("unsafe_site", 400)

  const { code: _code, detected, ...facts } = body
  void _code
  const { data, error } = await admin.rpc("wp_finish_connect", {
    p_code: code,
    p: { ...facts, detected: (detected ?? {}) as Json } as Json,
  })
  if (error) {
    console.error("[wp-connector] finish connect failed", error.message)
    return NextResponse.json(
      { ok: false, reason: "error", message: "Couldn't connect. Try again in a minute." },
      { status: 500, headers: noStore },
    )
  }
  const r = (data ?? {}) as {
    ok?: boolean
    reason?: string
    expected?: string
    connection_id?: string
    secret?: string
    client_name?: string
  }
  if (!r.ok || !r.connection_id || !r.secret)
    return fail(r.reason ?? "invalid", r.reason === "wrong_site" ? 409 : 404, r.expected)

  const connectionId = r.connection_id
  after(async () => {
    try {
      // The plugin stores the secret as soon as it gets this answer; give it a moment.
      await new Promise((resolve) => setTimeout(resolve, 3_000))
      const check = await checkWpConnection(admin, connectionId)
      // First full inventory (resumes from the cron if the site is large).
      if (check.connected)
        await syncConnection(admin, connectionId, { want: "full", maxMs: 45_000 })
    } catch (e) {
      console.error("[wp-connector] first check failed", e)
    }
  })

  return NextResponse.json(
    {
      ok: true,
      connection_id: connectionId,
      secret: r.secret,
      client_name: r.client_name ?? "",
      // Where the plugin may download article images from (media.sideload): our storage only.
      media_hosts: [new URL(getSupabaseUrl()).hostname],
    },
    { headers: noStore },
  )
}
