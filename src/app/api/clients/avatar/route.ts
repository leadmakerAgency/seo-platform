import { NextResponse, type NextRequest } from "next/server"

import { AVATAR_BUCKET, AVATAR_TYPES, isAvatarPath, type AvatarType } from "@/features/clients/avatar"
import { createSupabaseServerClient } from "@/lib/supabase/server"

/**
 * GET /api/clients/avatar?path=<client_id>/<uuid>.<ext> — a client's profile picture.
 * Read with the person's own session, so storage RLS decides (team members who can see the
 * client). A new picture always has a new path, so the browser may keep this one forever.
 */
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("path")
  if (!isAvatarPath(path)) return new NextResponse("Not found", { status: 404 })

  const supabase = await createSupabaseServerClient()
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims?.sub) return new NextResponse("Not signed in", { status: 401 })

  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).download(path)
  if (error || !data) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } })
  }
  const type = (AVATAR_TYPES as readonly string[]).includes(data.type) ? (data.type as AvatarType) : null
  if (!type) return new NextResponse("Not found", { status: 404 })

  return new NextResponse(data.stream(), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(data.size),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  })
}
