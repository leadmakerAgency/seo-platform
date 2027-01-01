import { fileResponse } from "@/features/reports/weekly/files"
import { getClientWeeklyReport } from "@/features/reports/weekly/public"

/** GET /report/week/<token>/xlsx: the client's file of an approved or sent weekly report (no sign-in). */
export async function GET(_request: Request, ctx: RouteContext<"/report/week/[token]/xlsx">) {
  const report = await getClientWeeklyReport((await ctx.params).token)
  if (!report) return new Response("This report link isn't active.", { status: 404 })
  return fileResponse("xlsx", report, false)
}
