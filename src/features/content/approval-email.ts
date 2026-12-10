import "server-only"

import type { Db } from "@/features/connections/sync"
import { hasReportEmail, reviewLinkBase } from "@/lib/env.server"
import { sendEmail } from "@/lib/messaging/email"
import { randomBytes } from "node:crypto"

/**
 * The email that asks a client to approve content (docs/plans/content-upgrade/00-plan.md,
 * feature 2). LeadMaker branding, the client's private link, no content in the email itself.
 * `admin` is the service client, used only after the caller checked the person's permission
 * (or from the content-publish job for the one reminder).
 */

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

export function approvalEmail(v: { clientName: string; count: number; link: string; manager: string | null; reminder: boolean }) {
  const things = v.count === 1 ? "1 item" : `${v.count} items`
  const subject = v.reminder ? `Reminder: content waiting for your OK · ${v.clientName}` : `Content ready for your OK · ${v.clientName}`
  const intro = v.reminder
    ? `A quick reminder: ${things} for ${v.clientName} ${v.count === 1 ? "is" : "are"} still waiting for your approval. Nothing goes out until you say yes.`
    : `We prepared ${things} for ${v.clientName}. Please take a look and approve ${v.count === 1 ? "it" : "them"}, or tell us what to change. It takes a minute and needs no login.`
  const signoff = v.manager ? `${v.manager}\nLeadMaker` : "The LeadMaker team"
  const text = ["Hi,", intro, `Review and approve: ${v.link}`, "Questions? Just reply to this email.", signoff].join("\n\n")
  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171930"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e0e0e8;border-radius:8px;padding:28px"><p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:#7224c0">Content to approve</p><p style="margin:0 0 20px;font-size:20px;font-weight:700">${escapeHtml(v.clientName)}</p>${p("Hi,")}${p(intro)}<p style="margin:24px 0"><a href="${escapeHtml(v.link)}" style="display:inline-block;background:#7224c0;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600">Review and approve</a></p>${p("Questions? Just reply to this email.")}${p(signoff)}</div><p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#5d5f72">LeadMaker · Lead generation built for growth</p></body></html>`
  return { subject, text, html }
}

export type ApprovalMail = { sent: boolean; link: string | null; note: string | null }

/**
 * Emails the client's contact the private link. Makes the link when the client has none yet
 * (never replaces a working one). Returns the link either way, so a person can send it themself.
 */
export async function sendApprovalEmail(admin: Db, clientId: string, origin: string, opts: { reminder?: boolean } = {}): Promise<ApprovalMail> {
  const [{ data: client }, { data: profile }, { data: link }, posts, articles] = await Promise.all([
    admin.from("clients").select("name, delete_after, owner:team_members!clients_owner_id_fkey(full_name, email)").eq("id", clientId).maybeSingle(),
    admin.from("client_business_profiles").select("contact_email").eq("client_id", clientId).maybeSingle(),
    admin.from("client_portal_links").select("token").eq("client_id", clientId).maybeSingle(),
    admin.from("content_posts").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("status", "draft").eq("approval", "pending"),
    admin.from("content_articles").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("status", "draft").eq("approval", "pending"),
  ])
  if (!client || client.delete_after) return { sent: false, link: null, note: "This client is being deleted." }
  const count = (posts.count ?? 0) + (articles.count ?? 0)
  if (count === 0) return { sent: false, link: null, note: null }

  let token = link?.token ?? null
  if (!token) {
    token = randomBytes(32).toString("base64url")
    const { error } = await admin.from("client_portal_links").insert({ client_id: clientId, token })
    if (error) return { sent: false, link: null, note: "Couldn't make the client's private link. Create it on the Requests page, then send again." }
  }
  const url = `${reviewLinkBase(origin)}/c/${token}`
  const to = profile?.contact_email?.trim()
  if (!to) return { sent: false, link: url, note: "The client has no contact email on their business profile, so nothing was emailed. Copy the link and send it yourself." }
  if (!hasReportEmail()) return { sent: false, link: url, note: "Email isn't set up on this server, so nothing was emailed. Copy the link and send it yourself." }

  const owner = client.owner as { full_name: string; email: string } | null
  try {
    await sendEmail({
      sender: "reports",
      fromName: "LeadMaker",
      to,
      replyTo: owner?.email ?? null,
      ...approvalEmail({ clientName: client.name, count, link: url, manager: owner?.full_name?.trim() || null, reminder: Boolean(opts.reminder) }),
      ref: `lm-content-approval-${clientId}-${Date.now()}`,
    })
    return { sent: true, link: url, note: null }
  } catch (error) {
    console.error("[content] approval email failed", clientId, error)
    return { sent: false, link: url, note: "The email didn't go out. Copy the link and send it yourself, or try again." }
  }
}
