import "server-only"

import { weekFrom } from "@/features/backlinks/links/week"
import { agencyToday } from "@/lib/dates"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { fileResponse, type WeeklyFile } from "./files"
import { getWeeklyClient, getWeeklyReport, reportData } from "./queries"

/** The team's download (?week=). RLS decides who can read it; a draft's PDF says DRAFT. */
export async function teamFile(kind: WeeklyFile, slug: string, rawWeek: string | null): Promise<Response> {
  const supabase = await createSupabaseServerClient()
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims?.sub) return new Response("Sign in to download the report.", { status: 401 })
  if (!rawWeek) return new Response("Pick a week.", { status: 400 })

  const { data: client } = await supabase.from("clients").select("id").eq("slug", slug).maybeSingle()
  if (!client) return new Response("Client not found.", { status: 404 })
  const report = await getWeeklyReport(client.id, weekFrom(rawWeek, agencyToday()))
  if (!report) return new Response("This report isn't made yet.", { status: 404 })
  return fileResponse(kind, reportData(await getWeeklyClient(client.id), report), report.status === "draft")
}
