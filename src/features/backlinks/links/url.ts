/**
 * The key a saved live link is compared by, so the same page can't be saved twice.
 * The database does the same in private.clean_live_url (0126); tests/fixtures/live-urls.json holds
 * the pairs both must give. Plain text on purpose: `URL` would re-encode what the database keeps.
 */
const TRACKING = /^(utm_.*|fbclid|gclid|gbraid|wbraid|dclid|msclkid|igshid|mc_cid|mc_eid)$/

export function liveLinkKey(raw: string | null | undefined): string | null {
  const address = (raw ?? "").trim().replace(/#[\s\S]*$/, "")
  const match = /^https?:\/\/([^/?]+)([\s\S]*)$/i.exec(address)
  if (!match || /^\s/.test(match[1])) return null
  const host = match[1]
    .replace(/^.*@/, "")
    .toLowerCase()
    .replace(/:(80|443)$/, "")
    .replace(/^www\./, "")
  const at = match[2].indexOf("?")
  const path = (at < 0 ? match[2] : match[2].slice(0, at)).replace(/\/+$/, "")
  const query = (at < 0 ? "" : match[2].slice(at + 1))
    .split("&")
    .filter((part) => part && !TRACKING.test(part.split("=")[0].toLowerCase()))
    .join("&")
  return host + path + (query ? `?${query}` : "")
}

/** The Monday of a day's week. Days are YYYY-MM-DD, as everywhere in the app. */
export function weekStart(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return date.toISOString().slice(0, 10)
}
