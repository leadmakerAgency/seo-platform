import type { NextRequest } from "next/server"

import { serveReleaseZip } from "@/features/wp-connector/releases"

/**
 * GET /downloads/leadmaker-connector.zip — the newest stable plugin release, for the link on
 * the client's onboarding page (docs/plans/wp-connector/10-releases-updates.md). No sign-in.
 */
export async function GET(request: NextRequest) {
  return serveReleaseZip(request.headers, null)
}
