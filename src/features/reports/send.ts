import "server-only"

import { after } from "next/server"

import { formatMonth } from "@/lib/dates"
import { reviewLinkBase } from "@/lib/env.server"
import { sendEmail } from "@/lib/messaging/email"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import type { Json } from "@/lib/supabase/database.types"
import { emailBody } from "./email"
import { type Db, reason } from "./gather/shared"
import { renderReportPdf, reportFileName } from "./pdf/render"
import { toHidden, toNarrative, toReportData } from "./queries"

/**
 * Sending a report (docs/plans/monthly-report/07-send.md): after report_start_send claimed it,
 * render the final PDF, keep a copy in the private client-reports bucket, email it with the
 * online link, then report_finish_send records sent or the reason it failed.
 */

export const REPORTS_BUCKET = "client-reports"
/** Above this the email carries only the link (SendGrid allows 30 MB, inboxes often less). */
export const MAX_ATTACHMENT = 10 * 1024 * 1024

export type StartedSend = {
  id: string
  client_id: string
  month: string
  view_token: string
  recipients: string[]
  cc: string[]
  message: string | null
  attempt: number
}

/** Where the client reads the report: the client host (connect.…) when set, else the app. */
export function reportPageUrl(origin: string, token: string) {
  return `${reviewLinkBase(origin)}/report/${token}`
}

export function reportEmail(v: {
  clientName: string
  month: string
  message: string | null
  link: string
  attached: boolean
  manager: { name: string; email: string } | null
}) {
  const monthName = formatMonth(v.month, true)
  const subject = `Your ${monthName} SEO report · ${v.clientName}`
  const intro =
    v.message?.trim() ||
    `Your ${monthName} report is ready. It shows what we worked on for ${v.clientName} in ${formatMonth(v.month)}, the results so far and what we're doing next.`
  return {
    subject,
    ...emailBody({
      eyebrow: "Monthly SEO report",
      title: `${v.clientName} · ${monthName}`,
      intro,
      link: v.link,
      files: v.attached ? "The PDF is attached too." : "You can download the PDF from that page.",
      manager: v.manager,
    }),
  }
}

export async function deliverReport(db: Db, s: StartedSend, origin: string) {
  let pdfPath: string | null = null
  let pdfBytes: number | null = null
  try {
    const { data: row, error } = await db
      .from("client_reports")
      .select("data, data_version, narrative, hidden_sections, client:clients(name, owner:team_members!clients_owner_id_fkey(full_name, email))")
      .eq("id", s.id)
      .single()
    if (error || !row) throw new Error(`Could not read the report: ${error?.message ?? "not found"}`)
    const data = toReportData(row.data, row.data_version)
    if (!data) throw new Error("The report has no numbers. Refresh it, approve it again, then send.")

    const pdf = await renderReportPdf({
      data,
      narrative: toNarrative(row.narrative),
      hidden: toHidden(row.hidden_sections),
      draft: false,
    })
    pdfBytes = pdf.length
    const path = `${s.client_id}/${s.month.slice(0, 7)}-${s.attempt}.pdf`
    const { error: upError } = await db.storage
      .from(REPORTS_BUCKET)
      .upload(path, pdf, { contentType: "application/pdf", upsert: true })
    if (upError) console.error("[reports] storing the pdf failed", upError)
    else pdfPath = path

    const clientName = row.client?.name ?? data.client.name
    const owner = row.client?.owner
    const manager = owner ? { name: owner.full_name?.trim() || "", email: owner.email } : null
    const attached = pdf.length <= MAX_ATTACHMENT
    const email = reportEmail({ clientName, month: s.month, message: s.message, link: reportPageUrl(origin, s.view_token), attached, manager })
    const { id: messageId } = await sendEmail({
      sender: "reports",
      fromName: "LeadMaker",
      to: s.recipients,
      cc: s.cc,
      replyTo: manager?.email ?? null,
      ...email,
      attachments: attached
        ? [{ filename: reportFileName(clientName, s.month), content: pdf.toString("base64"), type: "application/pdf" }]
        : undefined,
      ref: `lm-report-${s.id}-${s.attempt}`,
    })
    const { error: finishError } = await db.rpc("report_finish_send", {
      p_id: s.id,
      p: { ok: true, message_id: messageId, pdf_path: pdfPath, pdf_bytes: pdfBytes, to: [...s.recipients, ...s.cc] } as Json,
    })
    if (finishError) console.error("[reports] recording the send failed", finishError)
  } catch (e) {
    console.error("[reports] sending failed", s.id, e)
    await db.rpc("report_finish_send", {
      p_id: s.id,
      p: { ok: false, error: reason(e), pdf_path: pdfPath, pdf_bytes: pdfBytes } as Json,
    })
  }
}

/** Sends straight after the response: rendering and SendGrid take a few seconds. */
export function sendReportSoon(s: StartedSend, origin: string) {
  after(async () => {
    try {
      await deliverReport(createSupabaseAdminClient(), s, origin)
    } catch (e) {
      console.error("[reports] background send failed", e)
    }
  })
}
