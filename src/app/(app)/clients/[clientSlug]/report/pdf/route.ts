import { type NextRequest } from "next/server"

import { toHidden, toNarrative, toReportData } from "@/features/reports/queries"
import { renderReportPdf, reportFileName } from "@/features/reports/pdf/render"
import { agencyMonth, parseMonth } from "@/lib/dates"
import { createSupabaseServerClient } from "@/lib/supabase/server"

/**
 * GET /clients/<slug>/report/pdf?month=YYYY-MM — the team's download of a report as a PDF.
 * RLS decides who can read it (admins, managers and viewers on clients they see). Until the
 * report is approved the PDF carries a DRAFT watermark.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/clients/[clientSlug]/report/pdf">) {
  const supabase = await createSupabaseServerClient()
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims?.sub) return new Response("Sign in to download the report.", { status: 401 })

  const { clientSlug } = await ctx.params
  const month = parseMonth(request.nextUrl.searchParams.get("month") ?? undefined, agencyMonth())
  if (!month) return new Response("Pick a month.", { status: 400 })

  const { data: client } = await supabase.from("clients").select("id, name").eq("slug", clientSlug).maybeSingle()
  if (!client) return new Response("Client not found.", { status: 404 })
  const { data: report } = await supabase
    .from("client_reports")
    .select("status, data, data_version, narrative, hidden_sections")
    .eq("client_id", client.id)
    .eq("month", month)
    .maybeSingle()
  const data = report ? toReportData(report.data, report.data_version) : null
  if (!report || !data) return new Response("This report isn't made yet.", { status: 404 })

  try {
    const pdf = await renderReportPdf({
      data,
      narrative: toNarrative(report.narrative),
      hidden: toHidden(report.hidden_sections),
      draft: !["approved", "sending", "sent"].includes(report.status),
    })
    const name = reportFileName(client.name, month)
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (e) {
    console.error("[reports] pdf failed", e)
    return new Response("The PDF couldn't be made. Try again.", { status: 500 })
  }
}
