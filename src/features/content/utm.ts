/**
 * Tracking tags on links to the client's own website (docs/plans/content-upgrade/, feature 14).
 * Pure: only links on the client's domain change, a link that already has utm_ tags is left
 * alone, and everything else in the text stays exactly as written.
 */

export type UtmRule = {
  /** The client's site without "www." ("acmepools.com"). */
  host: string
  campaign: string
}

const hostOf = (website: string | null | undefined): string | null => {
  if (!website) return null
  try {
    const u = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`)
    return u.hostname.replace(/^www\./i, "").toLowerCase() || null
  } catch {
    return null
  }
}

export function utmRule(website: string | null | undefined, enabled: boolean, campaign: string | null | undefined): UtmRule | null {
  const host = hostOf(website)
  return enabled && host ? { host, campaign: campaign?.trim() || "social" } : null
}

/** One link, tagged when it points at the client's site and has no utm_ tags yet. */
export function tagUrl(url: string, rule: UtmRule | null, source: string): string {
  if (!rule) return url
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./i, "").toLowerCase()
    if (host !== rule.host && !host.endsWith(`.${rule.host}`)) return url
    if ([...u.searchParams.keys()].some((k) => k.toLowerCase().startsWith("utm_"))) return url
    u.searchParams.set("utm_source", source)
    u.searchParams.set("utm_medium", "social")
    u.searchParams.set("utm_campaign", rule.campaign)
    return u.toString()
  } catch {
    return url
  }
}

/** Every http(s) link in a text. Punctuation that ends a sentence is not part of the link. */
export function tagLinks(text: string, rule: UtmRule | null, source: string): string {
  if (!rule || !text) return text
  return text.replace(/https?:\/\/[^\s<>"')\]]+/gi, (raw) => {
    const tail = /[.,;:!?]+$/.exec(raw)?.[0] ?? ""
    const url = tail ? raw.slice(0, -tail.length) : raw
    return tagUrl(url, rule, source) + tail
  })
}
