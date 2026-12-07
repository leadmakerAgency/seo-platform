import { NextResponse, type NextRequest } from "next/server"

import { createSupabasePublicClient } from "@/lib/supabase/public"

const HEADERS = {
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
}

/** A 303 with a Location as given (relative for our own page, so the proxy's host stays). */
const go = (location: string) =>
  new NextResponse(null, { status: 303, headers: { ...HEADERS, Location: location } })

/**
 * "Review on Google / Facebook": records the click, then sends the customer to the client's
 * saved review link (never a URL from the request).
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/r/[token]/go">) {
  const { token } = await ctx.params
  const to = request.nextUrl.searchParams.get("to")
  if (!/^[A-Za-z0-9]{22}$/.test(token)) return go("/")
  const back = `/r/${token}`
  if (to !== "google" && to !== "facebook") return go(back)
  const { data } = await createSupabasePublicClient().rpc("review_page_click", {
    p_token: token,
    p_target: to,
  })
  const url = typeof data === "string" && /^https:\/\/[^\s]+$/.test(data) ? data : null
  return go(url ?? back)
}
