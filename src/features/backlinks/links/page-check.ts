import { checkPage } from "../ai-search/checks"
import type { PageSignals } from "../ai-search/fetcher"

/**
 * What one look at a weekly site's page tells us (plan 13, 4.5: public, listed by Google, links
 * show, alive, not a link seller). Pure: the page is opened by ai-search/fetcher.ts.
 */

export type EvidenceTest = "topic" | "country" | "rules" | "public" | "listed" | "links" | "alive" | "clean" | "found"
/** One test and its answer: yes, no, or "couldn't tell" (null). */
export type Evidence = { test: EvidenceTest; ok: boolean | null; note: string }
export type PageResult = {
  /** False when the site refused the visit or had a problem: "Not checked yet". */
  checked: boolean
  evidence: Evidence[]
  /** Fails a test that means Avoid. */
  avoid: boolean
  /** Google can't list the page: usable, but never "Post here". */
  weak: boolean
}

const LOGIN = /\/(login|log-in|signin|sign-in|signup|sign-up|register|join|auth|account\/(login|begin))(\/|\?|$)/i

export function readPage(p: PageSignals): PageResult {
  const none: PageResult = { checked: false, evidence: [], avoid: false, weak: false }
  if (p.status === "gone" || p.status === "unresolvable") {
    return { checked: true, avoid: true, weak: true, evidence: [{ test: "public", ok: false, note: "The page is gone" }] }
  }
  if (p.status !== "ok" && p.status !== "js_only") return none

  const evidence: Evidence[] = []
  const wall = Boolean(p.finalUrl && LOGIN.test(p.finalUrl))
  if (p.status === "js_only" && !wall) {
    // The page fills itself in the browser; only its Google setting can be read.
    evidence.push({ test: "public", ok: null, note: "Couldn't read the page without a browser" })
  } else {
    evidence.push({ test: "public", ok: !wall, note: wall ? "Opens only after signing in" : "Opens without signing in" })
  }
  evidence.push({ test: "listed", ok: !p.noindex, note: p.noindex ? "Asks Google not to list it" : "Google may list it" })
  if (p.status === "ok" && !wall) {
    evidence.push(
      p.outbound.total === 0
        ? { test: "links", ok: null, note: "No links to other sites seen on this page" }
        : p.pageNofollow || p.outbound.dofollow === 0
          ? { test: "links", ok: true, note: "Links show, marked nofollow" }
          : { test: "links", ok: true, note: "Links show and are followed" },
    )
  }
  const { flags } = checkPage(p, null)
  // "link_farm" (many links on one page) is normal for a forum, so it doesn't count here.
  const bad = flags.includes("sells_posts")
    ? "Sells posts or links"
    : flags.includes("spam_words")
      ? "Spam words on the page"
      : flags.includes("parked")
        ? "The domain is for sale"
        : null
  if (bad) evidence.push({ test: "clean", ok: false, note: bad })
  return { checked: true, evidence, avoid: wall || bad !== null, weak: p.noindex }
}
