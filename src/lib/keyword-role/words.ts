/**
 * Keyword wording: the client's services, cities and brand inside a keyword, and the words that
 * point at a guide or at a business page. Pure and tested (tests/keyword-role.test.mjs).
 */
import { foldPlural } from "@/lib/keyword-match/match"

import type { ClientTerm, ClientTerms } from "./types"

/** Lowercase words without accents or punctuation, plurals folded ("Companies" → "company"). */
export function words(text: string, lang = "en"): string[] {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]s\b/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => foldPlural(w, lang))
}

/** Words that describe any service and never tell two services apart. */
const GENERIC = new Set(
  words(
    "services service company companies agency agencies solutions provider providers firm firms business businesses " +
      "the and of for in a an near me my best top local professional expert experts specialist specialists",
  ),
)

/** The words that make a term itself: "SDR Services" → ["sdr"]. Falls back to all words. */
function coreWords(term: string, lang?: string): string[] {
  const all = words(term, lang)
  const core = all.filter((w) => !GENERIC.has(w))
  return core.length ? core : all
}

/** True when every core word of the term is in the keyword (any order). */
export function hasTerm(keywordWords: string[], term: string, lang?: string): boolean {
  const core = coreWords(term, lang)
  if (!core.length) return false
  const set = new Set(keywordWords)
  return core.every((w) => set.has(w))
}

/** The term (by name or synonym) the keyword names; the most specific one wins. */
export function findTerm(keywordWords: string[], terms: ClientTerm[], lang?: string): ClientTerm | null {
  let best: ClientTerm | null = null
  let bestSize = 0
  for (const t of terms) {
    for (const name of [t.name, ...t.synonyms]) {
      if (!name.trim() || !hasTerm(keywordWords, name, lang)) continue
      const size = coreWords(name, lang).length
      if (size > bestSize) {
        best = t
        bestSize = size
      }
    }
  }
  return best
}

const phrase = (list: string) => list.split("|").map((p) => ` ${p} `)

/** Words that point at a guide, an explainer or a comparison: an article. */
const ARTICLE_WORDS = phrase(
  "how to|how do|how does|how much|how many|how long|what is|what are|what does|why is|why do|why does|guide|guides|tips|ideas|" +
    "examples|example|vs|versus|checklist|meaning|definition|define|worth it|pros and cons|benefits of|difference between|" +
    "explained|tutorial|step by step|template|templates|statistics|stats|trends|history of|news|share price|stock price|" +
    "price target|forecast|salary|salaries|jobs|job|career|careers|course|courses|diy|yourself|faq|questions|" +
    "can i|should i|do i need|is it|are there|types of|kind of|list of",
)

/** Words that point at hiring, buying or booking: a business page. */
const PAGE_WORDS = phrase(
  "near me|nearby|hire|hiring a|company|companies|agency|agencies|service|services|contractor|contractors|provider|providers|" +
    "firm|firms|quote|quotes|book|booking|appointment|consultation|consultant|consultants|for sale|buy|order|free estimate|estimate|" +
    "repair|installation|install|outsource|outsourcing|outsourced|pricing|packages|plans|specialist|specialists|expert|experts|" +
    "lawyer|lawyers|attorney|attorneys|dentist|dentists|plumber|plumbers|electrician|electricians|clinic|shop|store|dealer|dealers|" +
    "insurance agent|insurance agents|broker|brokers",
)

/** Words that point at the business itself: contact, about, opening hours. */
const CONTACT_WORDS = phrase(
  "phone|phone number|number|contact|hours|opening hours|address|location|locations|directions|login|log in|sign in|" +
    "reviews|review|careers|about|email",
)

const QUESTION = /^(how|what|why|when|where|who|which|can|could|does|do|did|is|are|should|will|would)\b/

function hits(spaced: string, list: string[]): string[] {
  return list.filter((p) => spaced.includes(p)).map((p) => p.trim())
}

export type Wording = {
  article: string[]
  page: string[]
  contact: string[]
  question: boolean
  nearMe: boolean
}

/** The wording signals in a keyword. Plurals are folded the same way on both sides. */
export function wordingOf(keyword: string, lang?: string): Wording {
  const raw = keyword.toLowerCase().replace(/near\s*\.\s*me/g, "near me")
  const spaced = ` ${words(raw, lang).join(" ")} `
  const fold = (list: string[]) => list.map((p) => ` ${words(p, lang).join(" ")} `)
  const article = hits(spaced, fold(ARTICLE_WORDS))
  const page = hits(spaced, fold(PAGE_WORDS))
  const contact = hits(spaced, fold(CONTACT_WORDS))
  return {
    article: [...new Set(article)],
    page: [...new Set(page)],
    contact: [...new Set(contact)],
    question: QUESTION.test(raw.trim()) || raw.trim().endsWith("?"),
    nearMe: /\bnear ?me\b|\bnearby\b/.test(raw),
  }
}

/**
 * Brand words: the business name in order ("south africa sdr", not "sdr south africa"), or written
 * together like the domain ("southafricasdr"). Names shorter than 3 letters never count.
 */
export function brandMatch(keyword: string, brand: string[], lang?: string): boolean {
  const kw = words(keyword, lang)
  const spaced = ` ${kw.join(" ")} `
  const joined = kw.join("")
  return brand.some((b) => {
    const bw = words(b, lang)
    const flat = bw.join("")
    if (flat.length < 3) return false
    if (spaced.includes(` ${bw.join(" ")} `)) return true
    return flat.length >= 6 && joined.includes(flat)
  })
}

/** Is the keyword about anything the client does? Unknown (true) when nothing is set up. */
export function onTopic(keyword: string, terms: ClientTerms): boolean {
  const lists = [...terms.services.flatMap((s) => [s.name, ...s.synonyms]), ...terms.topics]
  if (!lists.some((t) => t.trim())) return true
  const kw = words(keyword, terms.lang)
  if (lists.some((t) => hasTerm(kw, t, terms.lang))) return true
  // Any distinctive word from a service or topic counts ("mining" from "junior mining news").
  const distinct = new Set(lists.flatMap((t) => coreWords(t, terms.lang)).filter((w) => w.length >= 4))
  return kw.some((w) => distinct.has(w))
}
