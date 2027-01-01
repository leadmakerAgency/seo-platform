import "server-only"

import { after } from "next/server"

import { weekLabel } from "@/features/backlinks/links/week"
import { reviewLinkBase } from "@/lib/env.server"
import { sendEmail } from "@/lib/messaging/email"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { emailBody } from "../email"
import { type Db, reason } from "../gather/shared"
import { MAX_ATTACHMENT, REPORTS_BUCKET } from "../send"
import { countLinks, toRows, weekDates, weeklyFileName, type WeeklyReportData } from "./data"
import { FILE_TYPES, weeklyFile } from "./files"

/**
 * Emailing a weekly report, like the monthly one (../send.ts): weekly_report_start_send claimed it,
 * then the PDF is made and kept, both files go out with the online link, and
 * weekly_report_finish_send records sent or the reason it failed.
 */

export type StartedWeeklySend = {
  id: string
  client_id: string
  week: string
  view_token: string
  recipients: string[]
  cc: string[]
  message: string | null
  attempt: number
}

export const weeklyPageUrl = (origin: string, token: string) => `${reviewLinkBase(origin)}/report/week/${token}`

export function weeklyEmail(v: {
  data: WeeklyReportData
  message: string | null
  link: string
  attached: boolean
  manager: { name: string } | null
}) {
  const dates = weekLabel(v.data.week)
  return {
    subject: `Weekly Work Report · ${v.data.client} · ${dates}`,
    ...emailBody({
      eyebrow: "Weekly Work Report",
      title: `${v.data.client} · ${weekDates(v.data.week)}`,
      intro:
        v.message?.trim() ||
        `Here is what we did for ${v.data.client} in the week of ${dates}: ${countLinks(v.data.rows.length)} went live on other websites. Each one is listed in the report.`,
      link: v.link,
      files: v.attached ? "The report is attached as a PDF and as an Excel file." : "You can download the PDF and the Excel file from that page.",
      manager: v.manager,
    }),
  }
}

async function deliver(db: Db, s: StartedWeeklySend, origin: string) {
  const finish = (p: Record<string, string | boolean | null>) => db.rpc("weekly_report_finish_send", { p_id: s.id, p })
  let pdfPath: string | null = null
  try {
    const { data: row, error } = await db
      .from("backlink_weekly_reports")
      .select(
        "rows, note, client:clients(name, website, owner:team_members!clients_owner_id_fkey(full_name, email), profile:client_business_profiles(business_name, website))",
      )
      .eq("id", s.id)
      .single()
    if (error || !row?.client) throw new Error(`Could not read the report: ${error?.message ?? "not found"}`)
    const { client } = row
    const data: WeeklyReportData = {
      client: client.profile?.business_name?.trim() || client.name,
      website: client.profile?.website || client.website,
      week: s.week,
      note: row.note,
      rows: toRows(row.rows),
    }
    const [pdf, xlsx] = await Promise.all([weeklyFile("pdf", data, false), weeklyFile("xlsx", data, false)])
    const path = `${s.client_id}/weekly/${s.week}-${s.attempt}.pdf`
    const { error: upError } = await db.storage.from(REPORTS_BUCKET).upload(path, pdf, { contentType: FILE_TYPES.pdf, upsert: true })
    if (upError) console.error("[weekly-report] storing the pdf failed", upError)
    else pdfPath = path

    const manager = client.owner ? { name: client.owner.full_name?.trim() || "", email: client.owner.email } : null
    const attached = pdf.length + xlsx.length <= MAX_ATTACHMENT
    const name = weeklyFileName(data.client, s.week)
    const { id: messageId } = await sendEmail({
      sender: "reports",
      fromName: "LeadMaker",
      to: s.recipients,
      cc: s.cc,
      replyTo: manager?.email ?? null,
      ...weeklyEmail({ data, message: s.message, link: weeklyPageUrl(origin, s.view_token), attached, manager }),
      attachments: attached
        ? [
            { filename: `${name}.pdf`, content: pdf.toString("base64"), type: FILE_TYPES.pdf },
            { filename: `${name}.xlsx`, content: xlsx.toString("base64"), type: FILE_TYPES.xlsx },
          ]
        : undefined,
      ref: `lm-weekly-report-${s.id}-${s.attempt}`,
    })
    const { error: finishError } = await finish({ ok: true, message_id: messageId, pdf_path: pdfPath })
    if (finishError) console.error("[weekly-report] recording the send failed", finishError)
  } catch (e) {
    console.error("[weekly-report] sending failed", s.id, e)
    await finish({ ok: false, error: reason(e), pdf_path: pdfPath })
  }
}

/** Straight after the response: the files and SendGrid take a few seconds. */
export function sendWeeklySoon(s: StartedWeeklySend, origin: string) {
  after(async () => {
    try {
      await deliver(createSupabaseAdminClient(), s, origin)
    } catch (e) {
      console.error("[weekly-report] background send failed", e)
    }
  })
}
