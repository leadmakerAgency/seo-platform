/**
 * The role decision (plan section 3d): brand first, then Google's results page, then the keyword's
 * wording, then DataForSEO's intent label. The client's services and cities say which page.
 * Pure and tested; the starting thresholds are tuned against tests/keyword-role.test.mjs.
 */
import { countKinds, emptyCounts, labelResult } from "./results"
import { ROLE_GROUP } from "./types"
import type {
  ClientTerm,
  ClientTerms,
  Confidence,
  KeywordRole,
  RoleDecision,
  RoleEvidence,
  RoleGroup,
  SerpShape,
} from "./types"
import { brandMatch, findTerm, onTopic, wordingOf, words } from "./words"

export type DecideInput = {
  phrase: string
  terms: ClientTerms
  serp: SerpShape | null
  serpCheckedAt?: string | null
  /** keyword_metrics.main_intent */
  dfsIntent: string | null
}

/** Below this many labelled results the page isn't read at all. */
const MIN_RESULTS = 5
/** A map pack at or above this block counts as "near the top". */
const PACK_TOP = 3

type Vote = { group: "page" | "article" | "mixed"; strength: "high" | "medium" } | null

function serpVote(e: NonNullable<RoleEvidence["serp"]>): Vote {
  if (e.total < MIN_RESULTS) return null
  const c = e.counts
  const pageLike = c.business + c.directory
  const articleLike = c.article + c.forum + c.video + c.reference
  const packTop = e.localPackAt !== null && e.localPackAt <= PACK_TOP
  const pack = e.localPackAt !== null

  if (pack && articleLike >= 4 && pageLike <= 5) return { group: "mixed", strength: "medium" }
  if (packTop && pageLike >= 5) return { group: "page", strength: "high" }
  if (pageLike >= 6) return { group: "page", strength: "high" }
  if (articleLike >= 6 && !packTop) return { group: "article", strength: "high" }
  if (packTop && pageLike >= 3) return { group: "page", strength: "medium" }
  if (pageLike >= 5) return { group: "page", strength: "medium" }
  if (articleLike >= 5 && !pack) return { group: "article", strength: "medium" }
  return { group: "mixed", strength: "medium" }
}

function wordingVote(w: RoleEvidence["wording"]): "page" | "article" | null {
  const article = w.article.length + (w.question ? 1 : 0)
  const page = w.page.length + (w.nearMe ? 1 : 0)
  if (article && !page) return "article"
  if (page && !article) return "page"
  if (w.question) return "article"
  return null
}

function dfsVote(intent: string | null): "page" | "article" | null {
  if (intent === "transactional" || intent === "commercial") return "page"
  if (intent === "informational") return "article"
  return null
}

const mainOf = (list: ClientTerm[]) => list.find((t) => t.isMain) ?? null

/** Which site page a page keyword belongs on. */
function pagePlace(
  ev: RoleEvidence,
  terms: ClientTerms,
  service: ClientTerm | null,
  city: ClientTerm | null,
): { role: KeywordRole; page: string | null } {
  if (city && !city.isMain) return { role: "city", page: city.name }
  if (ev.wording.question && service) return { role: "faq", page: service.name }
  if (service && !service.isMain && terms.services.length > 1) return { role: "service", page: service.name }
  const main = mainOf(terms.services) ?? terms.services[0] ?? null
  return { role: "home", page: main?.name ?? null }
}

function pick(group: RoleGroup, place: { role: KeywordRole; page: string | null }): KeywordRole {
  if (group === "page") return place.role
  return group as KeywordRole
}

export function decideRole(input: DecideInput): RoleDecision {
  const { terms } = input
  const lang = terms.lang
  const kw = words(input.phrase, lang)
  const wording = wordingOf(input.phrase, lang)
  const brand = brandMatch(input.phrase, terms.brand, lang)
  const service = findTerm(kw, terms.services, lang)
  const city = findTerm(kw, terms.cities, lang)
  const topical = brand || onTopic(input.phrase, terms)

  let serp: RoleEvidence["serp"] = null
  if (input.serp) {
    const top = input.serp.top
      .filter((r) => r.url)
      .slice(0, 10)
      .map((r) => {
        const host = (r.domain ?? "").toLowerCase().replace(/^www\./, "")
        const own = !!terms.domain && (host === terms.domain || host.endsWith(`.${terms.domain}`))
        return { ...r, kind: labelResult(r), own }
      })
    serp = {
      localPackAt: input.serp.localPackAt,
      counts: top.length ? countKinds(top.map((r) => r.kind)) : emptyCounts(),
      total: top.length,
      peopleAlsoAsk: input.serp.peopleAlsoAsk,
      featuredSnippet: input.serp.featuredSnippet,
      top,
      checkedAt: input.serpCheckedAt ?? null,
    }
  }

  const ev: RoleEvidence = {
    v: 1,
    serp,
    wording,
    brand,
    service: service?.name ?? null,
    city: city?.name ?? null,
    homeCity: !!city?.isMain,
    onTopic: topical,
    dfsIntent: input.dfsIntent,
    decidedBy: "none",
    lean: null,
  }
  const place = pagePlace(ev, terms, service, city)

  const done = (role: KeywordRole, confidence: Confidence, page: string | null): RoleDecision => {
    const decision = { role, group: ROLE_GROUP[role], confidence, page, evidence: ev, reason: "" }
    decision.reason = reasonFor(decision, terms)
    return decision
  }

  // 1. The brand: people looking for this business.
  if (brand) {
    ev.decidedBy = "brand"
    const contact = wording.contact.length > 0
    return done(contact ? "contact" : "home", "high", null)
  }

  // 2. Nothing to do with the client.
  if (!topical) {
    ev.decidedBy = "topic"
    return done("off_topic", "medium", null)
  }

  const fromSerp = serp ? serpVote(serp) : null
  const fromWords = wordingVote(wording)
  const fromDfs = dfsVote(input.dfsIntent)
  const supported = (mainOf(terms.services) ?? terms.services[0])?.name ?? null
  const articlePage = service?.name ?? supported

  // 3. Google's results page.
  if (fromSerp) {
    ev.decidedBy = "serp"
    if (fromSerp.group === "mixed") {
      const c = serp!.counts
      const pageLike = c.business + c.directory
      const articleLike = c.article + c.forum + c.video + c.reference
      ev.lean = fromWords ?? (serp!.localPackAt !== null || pageLike >= articleLike ? "page" : "article")
      return done("mixed", "low", ev.lean === "page" ? (place.page ?? supported) : articlePage)
    }
    const disagree = fromWords !== null && fromWords !== fromSerp.group
    let confidence: Confidence = fromSerp.strength === "high" ? (disagree ? "medium" : "high") : disagree ? "low" : "medium"
    if (fromSerp.group === "page" && !service && !city && !wording.nearMe && terms.services.length && confidence === "high") {
      confidence = "medium"
    }
    const role = pick(fromSerp.group, place)
    return done(role, confidence, role === "article" ? articlePage : place.page)
  }

  // 4. No results page yet: the wording, then DataForSEO, then the client's words.
  if (fromWords) {
    ev.decidedBy = "wording"
    const strong = wording.question || wording.nearMe || wording.article.length + wording.page.length >= 2
    const agree = fromDfs === null || fromDfs === fromWords
    const role = pick(fromWords, place)
    return done(role, strong && agree ? "medium" : "low", role === "article" ? articlePage : place.page)
  }
  // A service or city in the keyword beats DataForSEO's label, which is often wrong for those.
  if (service || city) {
    ev.decidedBy = "client"
    return done(place.role, "low", place.page)
  }
  if (fromDfs) {
    ev.decidedBy = "dfs"
    const role = pick(fromDfs, place)
    return done(role, "low", role === "article" ? articlePage : place.page)
  }
  ev.decidedBy = "none"
  ev.lean = null
  return done("mixed", "low", supported)
}

// ---------------------------------------------------------------------------
// The sentence the team sees (plan section 3e)
// ---------------------------------------------------------------------------

const quote = (list: string[]) => list.slice(0, 2).map((w) => `"${w}"`).join(" and ")

function serpSentence(s: NonNullable<RoleEvidence["serp"]>): string | null {
  if (s.total < MIN_RESULTS) return null
  const c = s.counts
  const pageLike = c.business + c.directory
  const articleLike = c.article + c.forum + c.video + c.reference
  const parts: string[] = []
  if (s.localPackAt !== null) parts.push(s.localPackAt <= PACK_TOP ? "Map pack near the top" : "A map pack further down")
  const of = `of ${s.total}`
  if (pageLike >= 5) parts.push(`${pageLike} ${of} results are business pages or listings`)
  else if (articleLike >= 5) parts.push(`${articleLike} ${of} results are articles, guides or videos`)
  else parts.push(`Google shows ${pageLike} business pages or listings and ${articleLike} articles`)
  let text = parts.join(" and ")
  if (s.peopleAlsoAsk && articleLike >= pageLike) text += "; People also ask shows"
  return `${text}.`
}

function wordingSentence(ev: RoleEvidence): string | null {
  const w = ev.wording
  if (w.nearMe) return `"Near me" means someone wants a business nearby.`
  if (w.question && !w.article.length) return "It's a question, so people want an answer."
  if (w.article.length && !w.page.length) return `${quote(w.article)} point${w.article.length > 1 ? "" : "s"} to a guide.`
  if (w.page.length && !w.article.length) return `${quote(w.page)} point${w.page.length > 1 ? "" : "s"} to hiring or buying.`
  return null
}

function clientSentence(ev: RoleEvidence): string | null {
  const bits: string[] = []
  if (ev.service) bits.push(`the "${ev.service}" service`)
  if (ev.city) bits.push(ev.homeCity ? `${ev.city}, the home city` : `${ev.city}, a city the client serves`)
  return bits.length ? `Names ${bits.join(" and ")}.` : null
}

function conclusion(d: Pick<RoleDecision, "role" | "page" | "evidence">, terms: ClientTerms): string {
  const page = d.page
  switch (d.role) {
    case "home":
      return d.evidence.brand ? "People are looking for this business: the home page." : `Belongs on the home page${page ? ` (main service: ${page})` : ""}.`
    case "service":
      return `Belongs on the ${page ?? "service"} page.`
    case "city":
      return `Belongs on the ${page ?? "city"} page.`
    case "contact":
      return "People want this business's details: the Contact or About page."
    case "faq":
      return `Answer it in an FAQ on the ${page ?? "service"} page.`
    case "article":
      return `Write an article${page ? ` and link it to the ${page} page` : ""}.`
    case "mixed":
      if (d.evidence.decidedBy === "none") return "Not enough to go on yet: check the results by hand."
      return d.evidence.lean === "article"
        ? `Google is split: an article can rank, linked to the ${page ?? "service"} page.`
        : `Google is split: let the ${page ?? "service"} page own it and support it with an article.`
    case "off_topic":
      return terms.services.length || terms.topics.length
        ? "It isn't about any of the client's services or topics."
        : "It isn't about the client's business."
  }
}

export function reasonFor(d: Pick<RoleDecision, "role" | "page" | "evidence">, terms: ClientTerms): string {
  const ev = d.evidence
  const parts: string[] = []
  if (ev.decidedBy === "brand") parts.push("Names the business.")
  if (ev.serp) {
    const s = serpSentence(ev.serp)
    if (s) parts.push(s)
  } else if (d.role !== "off_topic" && ev.decidedBy !== "brand") {
    parts.push("Google's results aren't checked yet.")
  }
  if (ev.decidedBy !== "brand" && d.role !== "off_topic") {
    const w = wordingSentence(ev)
    if (w) parts.push(w)
    const c = clientSentence(ev)
    if (c) parts.push(c)
    if (ev.decidedBy === "dfs" && ev.dfsIntent) parts.push(`DataForSEO calls it ${ev.dfsIntent}.`)
  }
  parts.push(conclusion(d, terms))
  return parts.join(" ").slice(0, 400)
}
