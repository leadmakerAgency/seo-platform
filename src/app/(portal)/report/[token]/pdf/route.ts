import { renderReportPdf, reportFileName } from "@/features/reports/pdf/render"
import { getClientReport } from "@/features/reports/public"

/** GET /report/<token>/pdf — the client's PDF of an approved or sent report (no sign-in). */
export async function GET(_request: Request, ctx: RouteContext<"/report/[token]/pdf">) {
  const { token } = await ctx.params
  const report = await getClientReport(token)
  if (!report) return new Response("This report link isn't active.", { status: 404 })
  try {
    const pdf = await renderReportPdf({ ...report, draft: false })
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${reportFileName(report.data.client.name, report.month)}"`,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      },
    })
  } catch (e) {
    console.error("[reports] client pdf failed", e)
    return new Response("The PDF couldn't be made. Try again in a minute.", { status: 500 })
  }
}
