import { Parser } from "htmlparser2"

import { readRobots, type OpenedPage } from "../ai-search/fetcher"
import type { PageState, LinkState } from "./check-view"
import { liveLinkKey } from "./url"

/**
 * What one look at a saved link tells us (plan 13, Phase 7): does the page open, is there a
 * clickable link to the client, and how is it marked. Pure: the page is opened by check-links.ts.
 * When the answer isn't certain it says "unknown" and a person looks; it never guesses "followed".
 */

export type LinkCheck = {
  pageState: PageState
  linkState: LinkState
  /** False when the page asks Google not to list it; null when that couldn't be read. */
  indexable: boolean | null
  finalUrl: string | null
  note: string
}

type Found = { href: string; words: string; state: LinkState }
type Read = {
  links: Found[]
  text: string
  title: string
  /** The client's address is only in the page's code, so the page fills itself in the browser. */
  inCode: boolean
  scripts: number
  noindex: boolean
}

const HIDDEN = new Set(["script", "style", "template", "noscript", "svg"])
const squash = (s: string) => s.replace(/\s+/g, " ").trim()
/** Lowercase words with single spaces, so "DMD Skin-Sciences" and "dmd skin sciences" match. */
const words = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `
const bare = (host: string) => host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "")
const belongsTo = (host: string, own: string) => bare(host) === own || bare(host).endsWith(`.${own}`)
const SHARE = /\/(share|sharer|sharing|intent|dialog|pin\/create|submit|login|signin|sign-in|signup|sign-up|register)\b/i

function urlOf(href: string, base: URL): URL | null {
  try {
    const u = new URL(href.trim(), base)
    return u.protocol === "http:" || u.protocol === "https:" ? u : null
  } catch {
    return null
  }
}

/** The site sends visitors through its own address first ("/redirect?url=https://client.com"). */
function wrapped(u: URL, base: URL, own: string): URL | null {
  const same = belongsTo(u.hostname, bare(base.hostname)) || belongsTo(base.hostname, bare(u.hostname))
  if (!same || SHARE.test(u.pathname)) return null
  for (const v of u.searchParams.values()) {
    const inner = /^https?:\/\//i.test(v) ? urlOf(v, base) : null
    if (inner && belongsTo(inner.hostname, own)) return inner
  }
  return null
}

/** Read the page's links, text and Google setting. `own` is the client's host without www. */
export function readLinks(html: string, base: URL, own: string, robotsHeader = ""): Read {
  const links: (Found & { rel: string })[] = []
  const metas: string[] = []
  let text = ""
  let title = ""
  let inCode = false
  let scripts = 0
  let hidden = 0
  let inTitle = false
  let open: (Found & { rel: string }) | null = null
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === "script") scripts++
        if (HIDDEN.has(name)) hidden++
        else if (name === "title") inTitle = true
        else if (name === "base" && attrs.href) base = urlOf(attrs.href, base) ?? base
        else if (name === "meta" && /^(robots|googlebot)$/i.test(attrs.name ?? "")) metas.push(attrs.content ?? "")
        else if (name === "img" && open && attrs.alt) open.words += ` ${attrs.alt}`
        if ((name !== "a" && name !== "area") || hidden) return
        open = null
        const u = attrs.href ? urlOf(attrs.href, base) : null
        if (!u) return
        const rel = (attrs.rel ?? "").toLowerCase()
        const mark = (direct: boolean): LinkState =>
          /\bsponsored\b/.test(rel) ? "sponsored" : /\bugc\b/.test(rel) ? "ugc" : /\bnofollow\b/.test(rel) || !direct ? "nofollow" : "followed"
        const inner = belongsTo(u.hostname, own) ? null : wrapped(u, base, own)
        if (!inner && !belongsTo(u.hostname, own)) return
        open = { href: (inner ?? u).toString(), words: attrs.title ?? "", state: mark(!inner), rel }
        links.push(open)
      },
      ontext(t) {
        if (hidden) {
          if (!inCode && t.toLowerCase().includes(own)) inCode = true
          return
        }
        if (inTitle) title += t
        else if (text.length < 400_000) text += t
        if (open) open.words += t
      },
      onclosetag(name) {
        if (HIDDEN.has(name)) hidden = Math.max(0, hidden - 1)
        else if (name === "title") inTitle = false
        else if (name === "a") open = null
        else if (text.length < 400_000) text += " "
      },
    },
    { decodeEntities: true, lowerCaseTags: true },
  )
  parser.write(html)
  parser.end()
  const robots = readRobots(metas, robotsHeader)
  return {
    links: links.map(({ href, words: w, state }) => ({
      href,
      words: squash(w).slice(0, 80),
      state: robots.nofollow && state === "followed" ? "nofollow" : state,
    })),
    text: squash(text),
    title: squash(title).slice(0, 300),
    inCode,
    scripts,
    noindex: robots.noindex,
  }
}

const LOGIN_PATH = /\/(login|log-in|signin|sign-in|signup|sign-up|register|join|auth|authwall|account\/(login|begin))(\/|\?|$)/i
const LOGIN_TITLE = /^(log ?in|sign ?in|sign ?up|join|create (an|your) account)\b/i
const CHALLENGE = /^(just a moment|attention required|access denied|verify(ing)? you are (a )?human|are you a robot|robot check|security check|please wait|one moment, please|checking your browser)/i
const NOT_FOUND =
  /^(error )?404\b|^(oops\W+)?(page )?not found\b|\b(page|post|profile|content|user|image|file|link)\b.{0,14}\b(not found|not available|unavailable|(isn|wasn).?t (found|available)|(doesn|don|does no).?t exist|(can|could).{0,3}(not|t) be found)|\bno longer (available|exists)\b/i

/** "DMD Skin Sciences LLC" is written without the LLC on most pages. */
const shortName = (name: string) => squash(name.replace(/[,.]?\s+(llc|inc|ltd|corp|co|gmbh|pty|plc)\.?$/i, ""))
const short = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 120)

export function judgeLink(page: OpenedPage, client: { host: string | null; name: string }, url: string): LinkCheck {
  const say = (pageState: PageState, linkState: LinkState, note: string, indexable: boolean | null = null): LinkCheck => ({
    pageState, linkState, indexable, finalUrl: page.finalUrl, note: note.slice(0, 300),
  })
  switch (page.status) {
    case "gone":
      return say("gone", "unknown", `The site says this page doesn't exist (${page.httpStatus}).`)
    case "unresolvable":
      return say("gone", "unknown", "The website's address doesn't work.")
    case "closed":
      return say("login_wall", "unknown", "This site doesn't allow automatic visits. Open the link and look.")
    case "blocked":
      return say("blocked", "unknown", `The site refused the automatic check (${page.httpStatus}). Open the link and look.`)
    case "server_error":
      return say("error", "unknown", `The site had a problem (${page.httpStatus}).`)
    case "not_html":
      return say("open", "unknown", "This is a file, not a page, so a link can't be read from it.")
    case "unsafe":
      return say("error", "unknown", "This address can't be opened from the internet.")
    case "error":
      return page.httpStatus !== null && page.httpStatus >= 400
        ? say("blocked", "unknown", `The site refused the automatic check (${page.httpStatus}). Open the link and look.`)
        : say("error", "unknown", "The page didn't open in time.")
  }
  if (!client.host) return say("open", "unknown", "This client has no website saved, so there is nothing to look for.")

  const final = new URL(page.finalUrl ?? url)
  const r = readLinks(page.html, final, client.host, page.robotsHeader)
  const listed = !r.noindex

  const best = r.links.find((l) => l.state === "followed") ?? r.links[0]
  if (best) {
    const others = r.links.length - 1
    const label = /^https?:/i.test(best.words) ? "" : best.words
    return say(
      "open",
      best.state,
      `Goes to ${short(best.href)}${label ? ` with the words “${label}”` : ""}${others > 0 ? `, and ${others} more on the page` : ""}.`,
      listed,
    )
  }
  if (CHALLENGE.test(r.title)) return say("blocked", "unknown", "The site checks for robots before it shows the page. Open the link and look.")
  const asked = new URL(url)
  if ((LOGIN_PATH.test(final.pathname) && !LOGIN_PATH.test(asked.pathname)) || LOGIN_TITLE.test(r.title))
    return say("login_wall", "unknown", "The page opens only after signing in.")
  if (NOT_FOUND.test(r.title)) return say("gone", "unknown", `The page's title says “${r.title.slice(0, 120)}”.`)
  // Missing posts are often sent to the front page instead of a "not found" page.
  if (final.pathname === "/" && !final.search && asked.pathname !== "/" && liveLinkKey(url) !== liveLinkKey(final.toString()))
    return say("open", "not_found", "The address now opens the site's front page.", listed)

  const text = r.text.toLowerCase()
  const name = words(shortName(client.name))
  const named = text.includes(client.host) || (name.trim().length >= 4 && words(`${r.title} ${r.text}`).includes(name))
  if (!named && (r.inCode || (r.text.split(" ").length < 60 && r.scripts >= 3)))
    return say("needs_js", "unknown", "The page only fills itself in a browser. Open the link and look.", listed)
  if (page.cut) return say("open", "unknown", "The page is too long to read to its end. Open the link and look.", listed)
  return named
    ? say("open", "text_only", "The client is named on the page, but the name isn't clickable.", listed)
    : say("open", "not_found", "No link to the client and no mention of its name on the page.", listed)
}
