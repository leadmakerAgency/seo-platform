/**
 * Pure helpers for review requests (server and browser): message templates, phone numbers and
 * the customer CSV. docs/plans/reviews/01-overview.md.
 */

export type TemplateValues = { firstName: string; business: string; link: string }

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there"
}

/** Fills {first_name}, {business} and {link}. Unknown braces stay as they are. */
export function renderTemplate(template: string, v: TemplateValues): string {
  return template
    .replace(/\{first_name\}/g, v.firstName)
    .replace(/\{business\}/g, v.business)
    .replace(/\{link\}/g, v.link)
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

/**
 * The email body as plain text plus a simple HTML version: every value escaped, the review link
 * as a button, and the "don't send me these" link at the bottom.
 */
export function reviewEmail(
  template: string,
  v: TemplateValues,
  stopUrl: string,
): { text: string; html: string } {
  const text = `${renderTemplate(template, v)}\n\n—\nYou got this because you recently used ${v.business}. Don't want these emails? ${stopUrl}`
  const marker = "\u0000LINK\u0000"
  const withMarker = renderTemplate(template, { ...v, link: marker })
  const paragraphs = withMarker
    .split(/\n{2,}/)
    .map((p) => {
      if (p.trim() === marker) {
        return `<p style="margin:24px 0"><a href="${escapeHtml(v.link)}" style="display:inline-block;background:#5b3df5;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600">Rate your experience</a></p>`
      }
      const safe = escapeHtml(p)
        .split(marker)
        .join(`<a href="${escapeHtml(v.link)}" style="color:#5b3df5">${escapeHtml(v.link)}</a>`)
        .replace(/\n/g, "<br>")
      return `<p style="margin:0 0 16px">${safe}</p>`
    })
    .join("")
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d1b2c"><div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e3ec;border-radius:8px;padding:28px">${paragraphs}</div><p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#6b6880">You got this because you recently used ${escapeHtml(v.business)}. <a href="${escapeHtml(stopUrl)}" style="color:#6b6880">Don't send me these</a></p></body></html>`
  return { text, html }
}

/** The text message; Twilio needs the opt-out words on a first message. */
export function reviewSms(template: string, v: TemplateValues): string {
  const body = renderTemplate(template, v).trim()
  return /\bstop\b/i.test(body) ? body : `${body} Reply STOP to opt out.`
}

/**
 * A phone number in +E.164, or null. Numbers without a country code use the client's country:
 * 10 digits in the US/Canada (+1), otherwise the number must already start with + or 00.
 */
export function normalizePhone(raw: string | null | undefined, country = "US"): string | null {
  const s = (raw ?? "").trim()
  if (!s) return null
  let digits = s.replace(/[^\d+]/g, "")
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`
  if (digits.startsWith("+")) return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null
  const plain = digits.replace(/\D/g, "")
  if (country === "US" || country === "CA") {
    if (plain.length === 10) return `+1${plain}`
    if (plain.length === 11 && plain.startsWith("1")) return `+${plain}`
  }
  return null
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim().toLowerCase()
  return s && /^[^@\s<>",;]+@[^@\s<>",;]+\.[a-z]{2,}$/.test(s) && s.length <= 254 ? s : null
}

/** Minimal RFC 4180 reader: quotes, doubled quotes, commas or semicolons, CRLF. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "")
  const firstLine = src.split(/\r?\n/, 1)[0] ?? ""
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ","
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else cell += c
  }
  if (cell !== "" || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""))
}

export type CustomerRow = {
  name: string
  email: string | null
  phone: string | null
  note: string | null
}

const HEAD = {
  name: /^(full ?name|name|customer|customer name|client|client name|contact|contact name)$/i,
  first: /^(first ?name|given name)$/i,
  last: /^(last ?name|surname|family name)$/i,
  email: /^(e-?mail|email address|e-mail address)$/i,
  phone: /^(phone|phone number|mobile|mobile phone|cell|cell phone|telephone|tel|sms)$/i,
  note: /^(note|notes|job|job note|service|description)$/i,
}

/**
 * Customers from a CSV with a header row (name or first/last name, email, phone, note), in the
 * order they appear. Rows with a bad email or phone keep the raw value so the database says why.
 */
export function customersFromCsv(
  text: string,
  country = "US",
): { rows: CustomerRow[]; error: string | null } {
  const table = parseCsv(text)
  if (table.length < 2)
    return { rows: [], error: "The file needs a header row and at least one customer." }
  const head = table[0].map((h) => h.trim())
  const find = (re: RegExp) => head.findIndex((h) => re.test(h))
  const col = {
    name: find(HEAD.name),
    first: find(HEAD.first),
    last: find(HEAD.last),
    email: find(HEAD.email),
    phone: find(HEAD.phone),
    note: find(HEAD.note),
  }
  if (col.name < 0 && col.first < 0)
    return { rows: [], error: "Add a Name column (or First name and Last name)." }
  if (col.email < 0 && col.phone < 0) return { rows: [], error: "Add an Email or a Phone column." }
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "")
  const rows = table.slice(1).map((r) => {
    const name = col.name >= 0 ? at(r, col.name) : `${at(r, col.first)} ${at(r, col.last)}`.trim()
    const rawEmail = at(r, col.email)
    const rawPhone = at(r, col.phone)
    return {
      name,
      email: rawEmail ? (normalizeEmail(rawEmail) ?? rawEmail) : null,
      phone: rawPhone ? (normalizePhone(rawPhone, country) ?? rawPhone) : null,
      note: at(r, col.note) || null,
    }
  })
  return { rows, error: rows.length > 500 ? "Upload at most 500 customers at a time." : null }
}

/** Texts go out 8:00–21:00 in the client's time zone. Returns when to try again, or null if now is fine. */
export function quietHoursDefer(now: Date, timeZone: string): Date | null {
  let hour: number
  try {
    hour = Number(
      new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now),
    )
  } catch {
    hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Phoenix",
        hour: "numeric",
        hourCycle: "h23",
      }).format(now),
    )
  }
  if (hour >= 8 && hour < 21) return null
  // Hours until 8:00 local, rounded to the next full hour.
  const wait = hour >= 21 ? 24 - hour + 8 : 8 - hour
  const next = new Date(now.getTime() + wait * 3_600_000)
  next.setUTCMinutes(5, 0, 0)
  return next
}
