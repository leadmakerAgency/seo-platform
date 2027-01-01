const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")

/** The body of a report email, monthly or weekly: a short text, the online link and who signs it. Pure. */
export function emailBody(v: {
  eyebrow: string
  title: string
  intro: string
  link: string
  /** One sentence about the attached files. */
  files: string
  manager: { name: string } | null
}): { text: string; html: string } {
  const signoff = v.manager?.name ? `${v.manager.name}\nLeadMaker` : "The LeadMaker team"
  const text = [
    "Hi,",
    v.intro,
    `Read it online: ${v.link}`,
    v.files,
    "Questions? Just reply to this email.",
    signoff,
  ].join("\n\n")

  const p = (s: string) => `<p style="margin:0 0 16px">${escapeHtml(s).replace(/\n/g, "<br>")}</p>`
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171930"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e0e0e8;border-radius:8px;padding:28px"><p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:#7224c0">${escapeHtml(v.eyebrow)}</p><p style="margin:0 0 20px;font-size:20px;font-weight:700">${escapeHtml(v.title)}</p>${p("Hi,")}${p(v.intro)}<p style="margin:24px 0"><a href="${escapeHtml(v.link)}" style="display:inline-block;background:#7224c0;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600">Read the report</a></p>${p(v.files)}${p("Questions? Just reply to this email.")}${p(signoff)}</div><p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#5d5f72">LeadMaker · Lead generation built for growth</p></body></html>`
  return { text, html }
}
