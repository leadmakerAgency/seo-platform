import type { NextRequest } from "next/server"

import { serveReleaseZip } from "@/features/wp-connector/releases"

/**
 * GET /api/wp/plugin/download?version=1.0.1 — the zip of one plugin release, for the plugin's
 * updater (which verifies its signature before installing). Without `version`: the newest
 * stable release.
 */
export async function GET(request: NextRequest) {
  return serveReleaseZip(request.headers, request.nextUrl.searchParams.get("version"))
}
