/**
 * Connection codes and site addresses for the LeadMaker Connector. Pure.
 */

/** Crockford base32 without I, L, O, U (the same alphabet the database uses). */
const CODE_CORE = /^[0-9A-HJKMNP-TV-Z]{8}$/

/** "lmc7f3kq9xp", "LMC-7F3K-Q9XP", " 7f3k q9xp " → "LMC-7F3K-Q9XP"; anything else → null. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  let c = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
  if (c.length === 11 && c.startsWith("LMC")) c = c.slice(3)
  return CODE_CORE.test(c) ? `LMC-${c.slice(0, 4)}-${c.slice(4)}` : null
}

/** Local WordPress (Playground, wp-env) is allowed only outside production, when asked for. */
export function allowLocalSites(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV !== "production" && env.WP_CONNECTOR_ALLOW_LOCAL === "1"
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9-]+\.localhost)$/

/**
 * Whether Shockwave may send requests to this address: https on a public host name (no IPs,
 * ports, credentials or internal names), so a site can't point us at our own network.
 * With `allowLocal`, http(s)://localhost:port too (development only).
 */
export function isCallableSiteUrl(url: string, allowLocal = false): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.username || u.password) return false
  const host = u.hostname.toLowerCase()
  if (allowLocal && LOCAL_HOST.test(host) && (u.protocol === "http:" || u.protocol === "https:"))
    return true
  if (u.protocol !== "https:" || (u.port && u.port !== "443")) return false
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(host)) return false // also rejects IPv4/IPv6
  return !/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$/.test(host)
}

/**
 * What a person typed ("example.com", "https://www.example.com/blog/") → "https://www.example.com",
 * or null when it can't be a public site. Paths, queries and fragments are dropped.
 */
export function normalizeSiteUrl(input: unknown, allowLocal = false): string | null {
  if (typeof input !== "string") return null
  let s = input.trim()
  if (!s || s.length > 300) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (u.username || u.password) return null
  const origin = `${u.protocol}//${u.host}`.toLowerCase()
  return isCallableSiteUrl(origin, allowLocal) ? origin : null
}

/** "https://www.Example.com/x" → "example.com" (as the database's private.wp_host). */
export function siteHost(url: string | null | undefined): string | null {
  const m = /^https?:\/\/([^/?#\s@]+)/i.exec(url ?? "")
  return m ? m[1].toLowerCase().replace(/^www\./, "") : null
}

/** The page in wp-admin that approves a code (the plugin reads lmc_code). */
export function oneClickUrl(siteUrl: string, code: string) {
  return `${siteUrl.replace(/\/+$/, "")}/wp-admin/admin.php?page=leadmaker-connector&lmc_code=${encodeURIComponent(code)}`
}

/** "1.2.10" ≥ "1.2.9". Non-numeric parts count as 0. */
export function versionAtLeast(version: string | null | undefined, min: string) {
  const a = String(version ?? "0")
    .split(/[.+-]/)
    .map((n) => Number.parseInt(n, 10) || 0)
  const b = min.split(".").map((n) => Number.parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d > 0
  }
  return true
}
