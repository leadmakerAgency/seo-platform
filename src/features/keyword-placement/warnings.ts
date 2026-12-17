import type { Tone } from "@/components/common/status"
import type { KeywordPlacement } from "./types"
import { urlKey } from "./urls"

/** What needs attention about a keyword's place on the site (plan section 6c). Pure. */

export type PlacementIssue = "dropped" | "target_missing" | "competing" | "other_ranks" | "not_on_site" | "no_target"

export const ISSUE: Record<PlacementIssue, { label: string; tone: Tone; help: string }> = {
  dropped: { label: "Dropped from its page", tone: "danger", help: "It was on its target page at an earlier read and isn't there now. Check who edited the page." },
  target_missing: { label: "Target page missing it", tone: "warning", help: "The target page doesn't have this keyword, word for word, in its title, headings or text." },
  competing: { label: "Competing pages", tone: "warning", help: "Two or more pages have it in their SEO title or main heading. Point links at one page, change the angle of the other, or merge them." },
  other_ranks: { label: "Google ranks another page", tone: "warning", help: "The last two checks ranked a page that isn't the target page." },
  not_on_site: { label: "Not on the site", tone: "neutral", help: "No live page has it. Add it to its target page, or plan a page for it." },
  no_target: { label: "No target page", tone: "neutral", help: "Choose the one page this keyword is meant for." },
}

const BODY = ["seo_title", "h1", "heading", "text"] as const

/** Is the keyword on its target page, word for word, somewhere that counts? */
export const onTarget = (p: KeywordPlacement) => BODY.some((z) => (p.target?.hit?.zones[z]?.exact ?? 0) > 0)

export function issuesOf(
  p: KeywordPlacement | undefined,
  /** At least one page of the site has been read. */
  ready: boolean,
  ranking?: { url: string | null; previousUrl: string | null } | null,
): PlacementIssue[] {
  if (!p) return []
  const out: PlacementIssue[] = []
  if (p.dropped_at) out.push("dropped")
  const t = p.target
  if (t?.kind === "article" && t.state === "cancelled") out.push("target_missing")
  if (t?.kind === "page" && t.state !== "unread" && !p.dropped_at && !onTarget(p)) out.push("target_missing")
  if (ready && p.competing.length >= 2 && !p.everywhere) out.push("competing")
  if (t?.kind === "page" && t.url && ranking?.url && ranking.previousUrl) {
    const target = urlKey(t.url)
    if (urlKey(ranking.url) !== target && urlKey(ranking.previousUrl) !== target) out.push("other_ranks")
  }
  if (ready && p.pages === 0) out.push("not_on_site")
  if (!t) out.push("no_target")
  return out
}

/** "3 pages", "1 page + 1 draft", "Not yet". */
export function placeSummary(p: KeywordPlacement, ready: boolean): string {
  if (p.everywhere) return "Every page"
  const bits = [
    p.pages ? `${p.pages} ${p.pages === 1 ? "page" : "pages"}` : null,
    p.drafts ? `${p.drafts} ${p.drafts === 1 ? "draft" : "drafts"}` : null,
  ].filter(Boolean)
  return bits.length ? bits.join(" + ") : ready ? "Not yet" : "Not read yet"
}
