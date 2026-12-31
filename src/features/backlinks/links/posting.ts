import type { PageSignals } from "../ai-search/fetcher"
import { quoteOnPage } from "../ai-search/parse"
import type { PostingAnswer } from "../ai-search/schemas"
import type { Judged } from "../relevance"
import { readPage, type Evidence } from "./page-check"

/**
 * The 8 tests for a weekly place (plan 13, 4.5), decided in code: Claude reads the page, its rules
 * and one recent post; what it says about the rules only counts when the quote is really there.
 * Failing the topic, the rules, "public" or "not a link seller" means Avoid. Pure.
 */

export type PostingPages = {
  /** The place itself. */
  page: PageSignals | null
  rules: PageSignals | null
  post: PageSignals | null
}

export type PostingResult = {
  verdict: "post_here" | "ok" | "avoid"
  evidence: Evidence[]
  /** We opened the place's own page. */
  opened: boolean
  rulesNote: string | null
  rulesUrl: string | null
}

type PageLink = { url: string; label: string }

const RULES_FIRST = /\b(rules?|guidelines?|code of conduct|posting policy)\b/i
const RULES_NEXT = /\b(write for us|contribut(e|or|ors|ing)|submit (an? )?(article|post|story)|submissions?|become an? (author|writer|contributor)|faq|terms)\b/i
const POST = /\/(t|q|threads?|topics?|questions?|discussions?|posts?|articles?|blog|news|p)\/[^/]{6,}|viewtopic|showthread|\/20\d\d\/\d\d?\//i
const NOT_A_POST = /\/(login|signin|signup|register|tag|tags|category|categories|page|search|user|users|members?|author)(\/|\?|$)/i

const words = (l: PageLink) => {
  let path = ""
  try {
    path = decodeURIComponent(new URL(l.url).pathname)
  } catch {
    // a broken escape: the label is enough
  }
  return `${l.label} ${path.replace(/[-_/]+/g, " ")}`
}

const linksOf = (p: PageSignals): PageLink[] => [...p.actionLinks, ...p.internalLinks].filter((l) => /^https?:/i.test(l.url))
const same = (a: string, b: string | null) => a.split("#")[0].replace(/\/$/, "") === (b ?? "").split("#")[0].replace(/\/$/, "")

/** The page that says who may post, if the place links to one. */
export function rulesLinkOf(p: PageSignals): string | null {
  const links = linksOf(p).filter((l) => !same(l.url, p.finalUrl))
  return (links.find((l) => RULES_FIRST.test(words(l))) ?? links.find((l) => RULES_NEXT.test(words(l))))?.url ?? null
}

/** One post to look at: do links show, is it alive? */
export function recentPostOf(p: PageSignals): string | null {
  return (
    p.internalLinks.find((l) => l.label.length >= 15 && POST.test(l.url) && !NOT_A_POST.test(l.url) && !RULES_FIRST.test(words(l)) && !same(l.url, p.finalUrl))
      ?.url ?? null
  )
}

const RULES_NOTE = {
  allowed: "The rules let a business post",
  limited: "Posting is allowed, with limits",
  not_allowed: "The rules don't let a business post",
  unknown: "Nothing found about who may post",
} as const

const clean = (s: string | null | undefined, max: number) => s?.replace(/\s+/g, " ").trim().slice(0, max) || null

export function decidePosting(
  a: Pick<PostingAnswer, "rules" | "rules_quote" | "rules_note" | "alive" | "last_post" | "post_verdict" | "country_fit">,
  judged: Judged,
  pages: PostingPages,
  /** The page that names this place, when it wasn't a search result itself. */
  foundOn: string | null = null,
): PostingResult {
  const look = pages.page ? readPage(pages.page) : null
  const opened = look?.checked ?? false
  const readable = [pages.rules, pages.page, pages.post].filter((p): p is PageSignals => p?.status === "ok")

  // A claim about the rules needs its quote on one of the pages we read.
  const source = a.rules === "unknown" ? null : (readable.find((p) => quoteOnPage(a.rules_quote, p.text)) ?? null)
  const rules = source ? a.rules : "unknown"
  const note = source ? clean(a.rules_note, 200) : null

  const evidence: Evidence[] = [
    { test: "topic", ok: !judged.low, note: judged.matches ? `Matches ${judged.matches.replace(/^(\w)/, (c) => c.toLowerCase())}` : "Matches nothing in the setup" },
    a.country_fit >= 3
      ? { test: "country", ok: true, note: "Right country, or international" }
      : { test: "country", ok: false, note: "Made for another country or area" },
    { test: "rules", ok: rules === "unknown" ? null : rules !== "not_allowed", note: note ?? RULES_NOTE[rules] },
  ]
  if (foundOn) evidence.push({ test: "found", ok: true, note: `Named on ${hostOf(foundOn)}` })
  for (const e of look?.evidence ?? []) if (e.test !== "links") evidence.push(e)
  // A post shows better than the front page whether links show.
  const post = pages.post?.status === "ok" ? readPage(pages.post).evidence.find((e) => e.test === "links") : undefined
  const links = post?.ok ? post : (look?.evidence.find((e) => e.test === "links") ?? post)
  if (links) evidence.push(links)
  if (readable.length) {
    const last = clean(a.last_post, 40)
    evidence.push({
      test: "alive",
      ok: a.alive === "unknown" ? null : a.alive === "yes",
      note: a.alive === "yes" ? `Recent posts${last ? `, last seen ${last}` : ""}` : a.alive === "no" ? `No recent posts${last ? `, last seen ${last}` : ""}` : "Couldn't see when the last post was",
    })
  }

  const verdict: PostingResult["verdict"] =
    judged.low || rules === "not_allowed" || look?.avoid || a.post_verdict === "avoid"
      ? "avoid"
      : // "Post here" is for places we opened, whose rules we read and that are alive.
        a.post_verdict === "post_here" && pages.page?.status === "ok" && rules !== "unknown" && a.alive !== "no" && !look?.weak
        ? "post_here"
        : "ok"
  return { verdict, evidence, opened, rulesNote: note, rulesUrl: source ? source.finalUrl : null }
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return "another page"
  }
}
