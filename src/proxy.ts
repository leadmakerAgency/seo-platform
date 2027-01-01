import { NextResponse, type NextRequest } from "next/server"

import { clientHostPage } from "@/lib/client-host"
import { updateSession } from "@/lib/supabase/proxy"

const PRIVATE_HEADERS: Record<string, string> = {
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "private, no-store",
}

/**
 * The client address (ONBOARDING_HOST, e.g. connect.leadmaker.agency) serves only the pages we send
 * to clients and their customers (the list is in lib/client-host.ts). Nothing else from the app
 * answers there, and team sessions are never touched.
 */
function clientHost(request: NextRequest) {
  const { pathname } = request.nextUrl
  const page = clientHostPage(pathname)
  if (!page) return new NextResponse("Not found", { status: 404, headers: PRIVATE_HEADERS })
  let response = NextResponse.next()
  if (page !== pathname) {
    const url = request.nextUrl.clone()
    url.pathname = page
    response = NextResponse.rewrite(url)
  }
  for (const [key, value] of Object.entries(PRIVATE_HEADERS)) response.headers.set(key, value)
  return response
}

export async function proxy(request: NextRequest) {
  const configured = process.env.ONBOARDING_HOST?.trim().toLowerCase()
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "")
  if (configured && host === configured) return clientHost(request)
  return updateSession(request)
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
}
