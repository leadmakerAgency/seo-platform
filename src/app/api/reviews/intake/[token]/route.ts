import { after, NextResponse, type NextRequest } from "next/server"

import type { Db } from "@/features/connections/sync"
import { runReviewQueue, sendingChannels } from "@/features/reviews/send"
import { normalizeEmail, normalizePhone } from "@/features/reviews/templates"
import { reviewLinkBase } from "@/lib/env.server"
import { requestOrigin } from "@/lib/origin"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"

const HEADERS = { "Cache-Control": "no-store" }
const REASON: Record<string, string> = {
  unknown: "Unknown or turned-off intake link.",
  bad_link: "The server's link address isn't set up.",
  no_name: "name is required.",
  bad_email: "email isn't a valid address.",
  bad_phone: "phone isn't a valid number (use +country code).",
  no_contact: "Send an email or a phone number.",
  stopped: "This customer asked not to be contacted.",
  recent: "This customer was already asked in the last 90 days.",
  limit: "300 requests a day for this business.",
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

/**
 * A client's booking or invoicing tool adds a finished job's customer (POST JSON: name, email,
 * phone, note). The 32-character token in the path is the key; review_intake_create checks it
 * and applies the same rules as the Requests tab. The request goes out by email and/or text,
 * whichever the server can send and we have details for.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/reviews/intake/[token]">) {
  const { token } = await ctx.params
  if (!/^[A-Za-z0-9]{32}$/.test(token))
    return NextResponse.json(
      { ok: false, error: REASON.unknown },
      { status: 404, headers: HEADERS },
    )
  if (!hasSupabaseSecretKey())
    return NextResponse.json(
      { ok: false, error: "Not configured." },
      { status: 503, headers: HEADERS },
    )
  if (Number(request.headers.get("content-length") ?? 0) > 20_000) {
    return NextResponse.json(
      { ok: false, error: "Body too large." },
      { status: 413, headers: HEADERS },
    )
  }

  let body: Record<string, unknown>
  try {
    const type = request.headers.get("content-type") ?? ""
    if (
      type.includes("application/x-www-form-urlencoded") ||
      type.includes("multipart/form-data")
    ) {
      body = Object.fromEntries((await request.formData()).entries())
    } else {
      const parsed: unknown = JSON.parse((await request.text()).slice(0, 20_000))
      body =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {}
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "Send JSON with name, email and/or phone." },
      { status: 400, headers: HEADERS },
    )
  }

  const first = str(body.first_name ?? body.firstName, 60)
  const last = str(body.last_name ?? body.lastName, 60)
  const name =
    str(body.name ?? body.full_name ?? body.customer_name, 120) || `${first} ${last}`.trim()
  const rawEmail = str(body.email, 254)
  const rawPhone = str(body.phone ?? body.mobile, 40)
  const db = createSupabaseAdminClient() as unknown as Db

  // The business's country decides how a number without a country code is read. The database
  // checks the token again (and that the client is active) when it adds the customer.
  const { data: owner } = await db
    .from("review_settings")
    .select("client_id")
    .eq("intake_token", token)
    .maybeSingle()
  if (!owner)
    return NextResponse.json(
      { ok: false, reason: "unknown", error: REASON.unknown },
      { status: 404, headers: HEADERS },
    )
  const { data: client } = await db
    .from("clients")
    .select("country_code")
    .eq("id", owner.client_id)
    .maybeSingle()
  const row = {
    name,
    email: rawEmail ? (normalizeEmail(rawEmail) ?? rawEmail) : null,
    phone: rawPhone ? (normalizePhone(rawPhone, client?.country_code ?? "US") ?? rawPhone) : null,
    note: str(body.note ?? body.job, 300) || null,
  }
  const available = sendingChannels()
  const channels = [
    ...(available.email && row.email ? ["email"] : []),
    ...(available.sms && row.phone ? ["sms"] : []),
  ]
  const linkBase = reviewLinkBase(await requestOrigin())

  const { data, error } = await db.rpc("review_intake_create", {
    p_token: token,
    p_row: row as unknown as Json,
    p_channels: channels,
    p_link_base: linkBase,
  })
  if (error) {
    console.error("[reviews] intake failed", error.message)
    return NextResponse.json(
      { ok: false, error: "Something went wrong. Try again." },
      { status: 500, headers: HEADERS },
    )
  }
  const out = (data ?? {}) as { ok?: boolean; id?: string; reason?: string }
  if (!out.ok) {
    const status = out.reason === "unknown" ? 404 : out.reason === "limit" ? 429 : 422
    return NextResponse.json(
      { ok: false, reason: out.reason, error: REASON[out.reason ?? ""] ?? "Not added." },
      { status, headers: HEADERS },
    )
  }
  if (out.id && channels.length) {
    const id = out.id
    after(async () => {
      try {
        await runReviewQueue(db, { budgetMs: 20_000, ids: [id], reminders: false })
      } catch (e) {
        console.error("[reviews] intake send failed", e)
      }
    })
  }
  return NextResponse.json(
    { ok: true, id: out.id, sending: channels },
    { status: 201, headers: HEADERS },
  )
}
