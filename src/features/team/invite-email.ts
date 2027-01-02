import { ROLE_DESCRIPTIONS, ROLE_LABELS, type AppRole } from "@/lib/roles"
import { INVITE_DAYS } from "./invite-token"

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

/**
 * "You've been invited to Shockwave": the email a new team member gets. Pure. Tables and inline
 * styles because Outlook ignores most CSS; the logo's name is text, so it still reads when a mail
 * app blocks pictures.
 */
export function inviteEmail(v: {
  /** The new member's full name. */
  name: string
  email: string
  role: AppRole
  /** Who invited them; empty when that admin hasn't set a name. */
  inviter: string
  link: string
  /** The app's address, for the logo. */
  origin: string
}): { subject: string; text: string; html: string } {
  const first = v.name.trim().split(/\s+/)[0]
  const hello = first ? `Hi ${first},` : "Hi,"
  const who = v.inviter.trim() ? `${v.inviter.trim()} from LeadMaker` : "The LeadMaker team"
  const intro = `${who} invited you to Shockwave, the platform where we run SEO for our clients: rankings, content, backlinks, reviews and reports in one place.`
  const next = "Press the button, choose a password, and you're in."
  const expiry = `This invite works for ${INVITE_DAYS} days. If it runs out, ask for a new one.`
  const why = `This invite was sent to ${v.email}. If you weren't expecting it, you can ignore this email.`

  const text = [
    "You've been invited to Shockwave",
    hello,
    intro,
    `Your email: ${v.email}\nYour role: ${ROLE_LABELS[v.role]}. ${ROLE_DESCRIPTIONS[v.role]}`,
    `Accept the invite: ${v.link}`,
    "Open the link, choose a password, and you're in.",
    expiry,
    why,
    "LeadMaker · Lead generation built for growth",
  ].join("\n\n")

  const e = escapeHtml
  const p = (s: string, style = "margin:0 0 16px") => `<p style="${style}">${e(s)}</p>`
  const row = (label: string, value: string, note = "", last = false) =>
    `<tr><td style="padding:14px 18px;${last ? "" : "border-bottom:1px solid #e0e0e8;"}${FONT};font-size:15px;line-height:1.5;color:#171930"><span style="font-size:13px;color:#5d5f72">${e(label)}</span><br><strong style="font-weight:600">${e(value)}</strong>${note ? `<br><span style="font-size:14px;color:#5d5f72">${e(note)}</span>` : ""}</td></tr>`
  const table = `role="presentation" cellpadding="0" cellspacing="0" border="0"`

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>You've been invited to Shockwave</title>
</head>
<body style="margin:0;padding:0;background:#f4f3f8">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f4f3f8">${e(next)}</div>
<table ${table} width="100%" style="background:#f4f3f8"><tr><td align="center" style="padding:32px 16px">
<table ${table} width="100%" style="max-width:560px">
<tr><td style="padding:0 4px 20px"><table ${table}><tr>
<td style="padding-right:12px"><img src="${e(v.origin)}/email/shockwave-mark.png" width="21" height="40" alt="" style="display:block;border:0"></td>
<td style="${FONT};color:#171930"><span style="font-size:18px;line-height:22px;font-weight:700">Shockwave</span><br><span style="font-size:13px;line-height:18px;color:#5d5f72">by LeadMaker</span></td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid #e0e0e8;border-top:4px solid #7224c0;border-radius:8px;padding:32px 28px;${FONT};font-size:15px;line-height:1.55;color:#171930">
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.25;font-weight:700;color:#171930">You've been invited to Shockwave</h1>
${p(hello)}
${p(intro, "margin:0 0 24px")}
<table ${table} width="100%" style="border:1px solid #e0e0e8;border-radius:6px;border-collapse:separate">${row("Your email", v.email)}${row("Your role", ROLE_LABELS[v.role], ROLE_DESCRIPTIONS[v.role], true)}</table>
${p(next, "margin:24px 0 16px")}
<table ${table}><tr><td bgcolor="#7224c0" style="border-radius:6px"><a href="${e(v.link)}" style="display:inline-block;padding:14px 26px;border-radius:6px;background:#7224c0;color:#ffffff;${FONT};font-size:16px;font-weight:600;text-decoration:none">Accept the invite</a></td></tr></table>
${p(expiry, "margin:20px 0 0;font-size:14px;color:#5d5f72")}
<p style="margin:20px 0 0;padding-top:20px;border-top:1px solid #e0e0e8;font-size:13px;color:#5d5f72">Button not working? Copy this link into your browser:<br><a href="${e(v.link)}" style="color:#7224c0;word-break:break-all">${e(v.link)}</a></p>
</td></tr>
<tr><td style="padding:20px 4px 0;${FONT};font-size:13px;line-height:1.5;color:#5d5f72">${p(why, "margin:0 0 8px")}${p("LeadMaker · Lead generation built for growth", "margin:0")}</td></tr>
</table>
</td></tr></table>
</body>
</html>`

  return { subject: "You've been invited to Shockwave", text, html }
}
