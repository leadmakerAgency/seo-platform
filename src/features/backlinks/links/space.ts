import { siteKeyOf } from "../site-key"

/**
 * The topic place inside a big site: r/SkincareAddiction, a Quora Space, a Pinterest board, a
 * Medium publication, a LinkedIn or Facebook group (plan 13, 4.5). Pure.
 */

export type Space = {
  /** Lower case and stable, e.g. "reddit.com/r/skincareaddiction". Part of the site's identity. */
  key: string
  name: string
  url: string
}

const host = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m|old|new|mobile|[a-z]{2})\./, "")
const NOT_A_BOARD = new Set(["pin", "search", "ideas", "login", "business", "today", "_"])
const NOT_A_PUBLICATION = new Set(["m", "tag", "topic", "search", "me", "p", "about", "membership"])

function pathOf(u: URL): string[] {
  return u.pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s)
      } catch {
        return s
      }
    })
}

/** Null when the address isn't a topic place we know how to read. */
export function spaceOf(rawUrl: string): Space | null {
  let u: URL
  try {
    u = new URL(rawUrl.trim())
  } catch {
    return null
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null
  const h = host(u)
  const [a, b] = pathOf(u)
  const make = (key: string, name: string, url: string): Space => ({
    key: key.toLowerCase().slice(0, 300),
    name: name.slice(0, 160),
    url: url.slice(0, 1000),
  })

  if (h === "reddit.com" && a?.toLowerCase() === "r" && b && /^\w{2,50}$/.test(b))
    return make(`reddit.com/r/${b}`, `r/${b}`, `https://www.reddit.com/r/${b}/`)

  if (h === "quora.com" && a?.toLowerCase() === "topic" && b)
    return make(`quora.com/topic/${b}`, b.replace(/-/g, " "), `https://www.quora.com/topic/${b}`)
  // A Quora Space has its own subdomain; two-letter ones are languages.
  const quora = /^([a-z0-9-]{3,})\.quora\.com$/.exec(u.hostname.toLowerCase())
  if (quora && quora[1] !== "www" && quora[1] !== "help")
    return make(`${quora[1]}.quora.com`, quora[1].replace(/-/g, " "), `https://${quora[1]}.quora.com/`)

  if (h === "pinterest.com" && a && b && !NOT_A_BOARD.has(a.toLowerCase()) && !b.startsWith("_"))
    return make(`pinterest.com/${a}/${b}`, `${a} / ${b.replace(/-/g, " ")}`, `https://www.pinterest.com/${a}/${b}/`)

  if (h === "medium.com" && a && !a.startsWith("@") && !NOT_A_PUBLICATION.has(a.toLowerCase()))
    return make(`medium.com/${a}`, a.replace(/-/g, " "), `https://medium.com/${a}`)

  if ((h === "linkedin.com" || h === "facebook.com") && a?.toLowerCase() === "groups" && b)
    return make(`${h}/groups/${b}`, `Group ${b}`, `https://www.${h}/groups/${b}/`)

  return null
}

/** Sites that only make sense through a topic place inside them (`directories.weekly_ok`). */
const NEEDS_SPACE = new Set(["reddit.com", "quora.com", "pinterest.com"])

/** What to paste instead, when someone gives the whole of a very general site. */
export function spaceProblem(rawUrl: string): string | null {
  const domain = siteKeyOf(rawUrl)?.domain
  if (!domain || !NEEDS_SPACE.has(domain) || spaceOf(rawUrl)) return null
  return domain === "reddit.com"
    ? "Paste the link of one subreddit, like reddit.com/r/SkincareAddiction, not all of Reddit."
    : domain === "quora.com"
      ? "Paste the link of one Quora Space or topic, not all of Quora."
      : "Paste the link of one Pinterest board, not all of Pinterest."
}
