/**
 * SEO fields LeadMaker can change on a connector site (docs/plans/wp-connector/05-seo-adapters.md).
 * The same checks as the plugin's Seo_Ops::clean(), so the team sees a clear message before
 * anything is sent. The plugin checks again. No server imports: also used by the UI and checks.
 */

export const SEO_FIELDS = ["title", "description", "focus_keyword", "canonical", "noindex"] as const
export type SeoField = (typeof SEO_FIELDS)[number]

export type SeoFields = {
  title?: string
  description?: string
  focus_keyword?: string
  canonical?: string
  noindex?: boolean
}

/** Longest value the plugin accepts, in characters. */
export const SEO_MAX = {
  title: 600,
  description: 1000,
  focus_keyword: 200,
  canonical: 1000,
} as const

export const SEO_FIELD_LABELS: Record<SeoField, string> = {
  title: "SEO title",
  description: "Meta description",
  focus_keyword: "Focus keyword",
  canonical: "Canonical URL",
  noindex: "Noindex",
}

const isField = (k: string): k is SeoField => (SEO_FIELDS as readonly string[]).includes(k)

/**
 * Plain text the way the plugin stores it: tags and control characters removed, whitespace
 * collapsed. Template variables (%%title%%, %sitename%) are kept as typed.
 */
export function cleanSeoText(value: string): string {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "")

/** An http(s) address on the site's own host (with or without www), or null. */
export function cleanCanonical(value: string, homeUrl: string): string | null {
  let url: URL
  let home: URL
  try {
    url = new URL(value)
    home = new URL(homeUrl)
  } catch {
    return null
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null
  if (url.username || url.password) return null
  if (bareHost(url.hostname) !== bareHost(home.hostname)) return null
  return url.toString()
}

export type CleanResult = { ok: true; fields: SeoFields } | { ok: false; error: string }

/**
 * Checks the fields to send. `supports` is the list the site reported (null when unknown: the
 * plugin decides). An empty text clears the field so the SEO plugin's default applies.
 */
export function cleanSeoFields(
  input: unknown,
  opts: { homeUrl: string; supports?: readonly string[] | null },
): CleanResult {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return { ok: false, error: "Nothing to change." }
  const entries = Object.entries(input as Record<string, unknown>)
  if (entries.length === 0) return { ok: false, error: "Nothing to change." }

  if (opts.supports && opts.supports.length === 0) {
    return {
      ok: false,
      error:
        "LeadMaker can't edit the SEO plugin on this site. It works with Yoast SEO, Rank Math, All in One SEO, SEOPress and The SEO Framework.",
    }
  }

  const out: SeoFields = {}
  for (const [key, value] of entries) {
    if (!isField(key)) return { ok: false, error: "Nothing to change." }
    if (opts.supports && !opts.supports.includes(key)) {
      return {
        ok: false,
        error: `The SEO plugin on this site has no ${SEO_FIELD_LABELS[key].toLowerCase()} field.`,
      }
    }
    if (key === "noindex") {
      if (typeof value !== "boolean") return { ok: false, error: "Noindex must be on or off." }
      out.noindex = value
      continue
    }
    if (value !== null && typeof value !== "string")
      return { ok: false, error: `${SEO_FIELD_LABELS[key]} must be text.` }
    const text = cleanSeoText(value ?? "")
    // Characters as the plugin counts them (code points, not UTF-16 units).
    if ([...text].length > SEO_MAX[key]) {
      return {
        ok: false,
        error: `${SEO_FIELD_LABELS[key]} is longer than ${SEO_MAX[key]} characters.`,
      }
    }
    if (key === "canonical" && text !== "") {
      const url = cleanCanonical(text, opts.homeUrl)
      if (!url || [...url].length > SEO_MAX.canonical) {
        return {
          ok: false,
          error: "The canonical URL must be an http(s) address on the same website.",
        }
      }
      out.canonical = url
      continue
    }
    out[key] = text
  }
  return { ok: true, fields: out }
}
