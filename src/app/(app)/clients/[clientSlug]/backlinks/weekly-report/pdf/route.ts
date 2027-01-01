import type { NextRequest } from "next/server"

import { teamFile } from "@/features/reports/weekly/team-file"

/** GET /clients/<slug>/backlinks/weekly-report/pdf?week=YYYY-MM-DD */
export async function GET(request: NextRequest, ctx: RouteContext<"/clients/[clientSlug]/backlinks/weekly-report/pdf">) {
  const { clientSlug } = await ctx.params
  return teamFile("pdf", clientSlug, request.nextUrl.searchParams.get("week"))
}
