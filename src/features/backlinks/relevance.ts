import type { BriefSnapshot } from "./brief"
import type { WhatToDo } from "./constants"
import type { PostType } from "./links/constants"
import type { DirectoryType } from "./constants"

/**
 * The main rule of plan 13 (4.8), in code: only links related to this client. Claude answers per
 * site; these rules decide what the answer means, so a strong but unrelated site can never be
 * suggested. Pure (tests/relevance.test.mjs).
 */

/** One thing from the client's setup a site can match. Claude answers with the key. */
export type SetupItem = { key: string; kind: "core" | "adjacent" | "place" | "buyers"; label: string }

export function setupItems(
  brief: Pick<BriefSnapshot, "core_topics" | "adjacent_topics" | "audience">,
  services: string[],
  places: { label: string }[],
): SetupItem[] {
  const core = [...new Set([...brief.core_topics, ...services].map((s) => s.trim().toLowerCase()).filter(Boolean))]
  const adjacent = [...new Set(brief.adjacent_topics.map((s) => s.trim().toLowerCase()))].filter((t) => t && !core.includes(t))
  return [
    ...core.map((label, i) => ({ key: `T${i + 1}`, kind: "core" as const, label })),
    ...adjacent.map((label, i) => ({ key: `A${i + 1}`, kind: "adjacent" as const, label })),
    ...places.map((p, i) => ({ key: `P${i + 1}`, kind: "place" as const, label: p.label })),
    { key: "B", kind: "buyers" as const, label: brief.audience ? "the client's buyers" : "this kind of buyer" },
  ]
}

/** What Claude said about one site (shortlist.ts checks the shape). */
export type Answer = {
  fit: number
  match: string | null
  country_fit: number
  verdict: "keep" | "competitor" | "irrelevant" | "paid_link_seller" | "spam" | "not_a_link_opportunity"
  links: "onetime" | "weekly" | "both"
  what_to_do: WhatToDo | null
  post_types: PostType[]
  post_verdict: "post_here" | "ok" | "avoid" | null
  doable: number
  name: string
  reason: string
}

/** The best a site can score on what it matches: core topics count more than adjacent ones. */
const BEST_FIT = { core: 5, buyers: 4, adjacent: 4, place: 3 } as const

export type Judged = {
  /** 1–5 after the rules; under 3 is Low. */
  fit: number
  low: boolean
  /** What it matches, in words, or null. */
  matches: string | null
}

export function judge(a: Pick<Answer, "fit" | "match" | "country_fit">, items: SetupItem[]): Judged {
  const item = items.find((i) => i.key === a.match?.trim()) ?? null
  // Nothing in the setup to name: Low, however good the site is.
  if (!item) return { fit: Math.min(2, a.fit), low: true, matches: null }
  // Made for another country or area: Low as well.
  const fit = Math.min(a.fit, BEST_FIT[item.kind], a.country_fit <= 2 ? 2 : 5)
  const label = { core: "Core topic", adjacent: "Related topic", place: "Place", buyers: "Buyers" }[item.kind]
  return { fit, low: fit < 3, matches: `${label}: ${item.label}`.slice(0, 200) }
}

export type Rankable = { fit: number; doable: number; score: number; spam: number | null; verdict?: string | null }

/** Relevance first, then how doable it is, then the rule score with site strength. */
export function byRelevance(a: Rankable, b: Rankable): number {
  const here = (x: Rankable) => (x.verdict === "post_here" ? 1 : 0)
  return b.fit - a.fit || here(b) - here(a) || b.doable - a.doable || b.score - a.score
}

/** Can it be in a top list at all? */
export const suggestable = (r: Rankable) => r.fit >= 3 && r.verdict !== "avoid" && !(r.spam !== null && r.spam >= 60)

/** Big platforms: relevant only through a topic place inside them, never as a whole site. */
const GENERAL_PLATFORMS = new Set([
  "facebook.com", "instagram.com", "linkedin.com", "medium.com", "pinterest.com", "quora.com", "reddit.com",
  "substack.com", "threads.net", "tiktok.com", "tumblr.com", "twitter.com", "x.com", "youtube.com",
])
export const isGeneralPlatform = (domain: string) => GENERAL_PLATFORMS.has(domain)

/** These refuse automated visits, so their pages aren't opened ("Not checked yet"). */
const CLOSED = new Set(["facebook.com", "instagram.com", "linkedin.com", "pinterest.com", "quora.com", "reddit.com"])
export const opensForUs = (domain: string) => !CLOSED.has(domain)

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

/** Does the name belong to this address? "ZoomInfo" ↔ zoominfo.com, "The Philippine Star" ↔ philstar.com. */
function nameFits(name: string, host: string): boolean {
  const root = letters(host.split("/")[0].split(".").slice(0, -1).join("") || host)
  const n = letters(name)
  if (!n || !root) return false
  if (root.includes(n) || n.includes(root)) return true
  const parts = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  // "Philippine Chamber of Commerce and Industry" ↔ pcci.org.ph
  const initials = parts.filter((p) => !["a", "an", "and", "for", "in", "of", "the"].includes(p)).map((p) => p[0]).join("")
  if (initials.length >= 3 && root.startsWith(initials)) return true
  return parts.length <= 6 && parts.some((p) => p.length >= 4 && root.includes(p.slice(0, 4)))
}

/**
 * The site's real name. Old rows were named after a page title ("US Accredited Business Directory"
 * for zoominfo.com); Claude's answer is only taken when it fits the address.
 */
export function siteName(host: string, current: string, suggested: string | null): string {
  const s = suggested?.replace(/\s+/g, " ").trim().slice(0, 80) ?? ""
  if (s && !/https?:|[<>{}]/.test(s) && nameFits(s, host)) return s
  if (nameFits(current, host) && current.length <= 60) return current
  return host
}

/** Kinds of sites where people post again and again, so worth asking about Weekly. */
export const POSTABLE_TYPES: DirectoryType[] = ["community", "guest_post", "news_blog", "social"]
