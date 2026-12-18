/**
 * Addresses of a client's site: one key per real page, what to leave out, robots.txt and sitemaps
 * (docs/plans/keyword-placement/00-plan.md, section 3a). Pure functions, tested in tests/.
 */

import { ARTICLE_FOLDER } from "@/lib/keyword-role/page-type"

const TRACKING = /^(utm_|mc_|_hs|hsa_|pk_|mtm_)|^(gclid|gbraid|wbraid|fbclid|msclkid|yclid|igshid|srsltid|ref|source|_ga|_gl)$/i

export const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "")

/** Absolute http(s) address without fragment or tracking parameters, or null. */
export function cleanUrl(raw: string, base?: string): URL | null {
  let u: URL
  try {
    u = new URL(raw.trim(), base)
  } catch {
    return null
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null
  if (u.username || u.password || (u.port && u.port !== "80" && u.port !== "443")) return null
  u.hash = ""
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k)
  if (u.href.length > 2000) return null
  return u
}

/** http/https, "www.", a trailing slash and index files don't make another page. */
export function urlKey(url: URL | string): string {
  const u = typeof url === "string" ? cleanUrl(url) : url
  if (!u) return ""
  const path = u.pathname.replace(/\/{2,}/g, "/").replace(/\/index\.(html?|php)$/i, "/").replace(/\/+$/, "")
  return `${bareHost(u.hostname)}${path}${u.search}`
}

export const isHome = (u: URL) => /^\/(index\.(html?|php))?$/i.test(u.pathname) && !u.search

/** Archives, feeds, shop and account pages, and files: never a page a keyword is meant for. */
const SKIP_PATH =
  /\/(feed|tag|tags|category|categories|author|authors|page\/\d+|search|attachment|cart|checkout|basket|my-account|account|login|signin|sign-in|log-in|register|signup|sign-up|staff-login|wp-admin|wp-login\.php|wp-json|wp-content|wp-includes|xmlrpc\.php|cdn-cgi|admin|api|_next|comments)(\/|$)/i
const SKIP_FILE = /\.(?!html?$|php$|aspx?$)[a-z0-9]{2,5}$/i

/** Why an address is left out, or null to keep it. `patterns` are the client's own (plain text, * allowed). */
export function skipReason(u: URL, hosts: Set<string>, patterns: string[] = []): "other_site" | "query" | "file" | "archive" | "pattern" | null {
  if (!hosts.has(bareHost(u.hostname))) return "other_site"
  if (u.search) return "query"
  if (SKIP_FILE.test(u.pathname)) return "file"
  if (SKIP_PATH.test(u.pathname)) return "archive"
  if (patterns.some((p) => matchesPattern(u.pathname, p))) return "pattern"
  return null
}

/** "/shop/" matches anywhere in the path; "/de/*" from the start. Never a regular expression. */
export function matchesPattern(path: string, pattern: string): boolean {
  const p = pattern.trim().toLowerCase()
  if (!p) return false
  const parts = p.split("*")
  const text = path.toLowerCase()
  if (parts.length === 1) return text.includes(p)
  let at = 0
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue
    const found = text.indexOf(parts[i], at)
    if (found < 0 || (i === 0 && found !== 0)) return false
    at = found + parts[i].length
  }
  return parts[parts.length - 1] === "" || text.endsWith(parts[parts.length - 1])
}

// The same folders the page-type check calls articles (docs/plans/keyword-roles).
const POST_PATH = ARTICLE_FOLDER

export const kindOf = (u: URL): "home" | "post" | "page" => (isHome(u) ? "home" : POST_PATH.test(u.pathname) ? "post" : "page")

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------

export type Robots = { sitemaps: string[]; allows: (path: string) => boolean }

type Rule = { allow: boolean; path: string }

/** Rules for our own name if the file has them, else for "*". The longest matching rule wins. */
export function parseRobots(text: string, agent: string): Robots {
  const groups: { agents: string[]; rules: Rule[] }[] = []
  const sitemaps: string[] = []
  let open = false
  for (const line of text.slice(0, 500_000).split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    const value = m[2]
    if (key === "sitemap") {
      if (value) sitemaps.push(value)
    } else if (key === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] })
      groups[groups.length - 1].agents.push(value.toLowerCase())
      open = true
    } else if (key === "allow" || key === "disallow") {
      open = false
      // "Disallow:" with nothing after it allows everything.
      if (value && groups.length) groups[groups.length - 1].rules.push({ allow: key === "allow", path: value })
    }
  }
  const name = agent.toLowerCase()
  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && name.startsWith(a)))
  const rules = (own.length ? own : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules)
  return {
    sitemaps: [...new Set(sitemaps)],
    allows(path) {
      let best: Rule | null = null
      for (const r of rules) {
        if (!ruleMatches(path, r.path)) continue
        if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r
      }
      return best ? best.allow : true
    },
  }
}

function ruleMatches(path: string, rule: string): boolean {
  const end = rule.endsWith("$")
  const parts = (end ? rule.slice(0, -1) : rule).split("*")
  if (!path.startsWith(parts[0])) return false
  let at = parts[0].length
  for (let i = 1; i < parts.length; i++) {
    const last = i === parts.length - 1
    if (last && end) return parts[i] === "" || (path.length - parts[i].length >= at && path.endsWith(parts[i]))
    const found = path.indexOf(parts[i], at)
    if (found < 0) return false
    at = found + parts[i].length
  }
  return !end || at === path.length
}

// ---------------------------------------------------------------------------
// Sitemaps
// ---------------------------------------------------------------------------

export type SitemapEntry = { url: string; lastmod: number | null }

const unescapeXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim()

export function parseSitemap(xml: string): { index: boolean; entries: SitemapEntry[] } {
  const index = /<sitemapindex[\s>]/i.test(xml)
  const entries: SitemapEntry[] = []
  const tag = index ? "sitemap" : "url"
  for (const m of xml.matchAll(new RegExp(`<${tag}[\\s>]([\\s\\S]*?)</${tag}>`, "gi"))) {
    // Only the entry's own <loc>: image and video entries have theirs in <image:loc>.
    const loc = /<loc[^>]*>([\s\S]*?)<\/loc>/i.exec(m[1])?.[1]
    if (!loc) continue
    const at = Date.parse(unescapeXml(/<lastmod[^>]*>([\s\S]*?)<\/lastmod>/i.exec(m[1])?.[1] ?? ""))
    entries.push({ url: unescapeXml(loc), lastmod: Number.isFinite(at) ? at : null })
  }
  // A plain text sitemap: one address a line.
  if (!entries.length && !/<[a-z]/i.test(xml)) {
    for (const line of xml.split(/\r?\n/)) if (/^https?:\/\/\S+$/i.test(line.trim())) entries.push({ url: line.trim(), lastmod: null })
  }
  return { index, entries }
}
