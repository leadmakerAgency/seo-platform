/**
 * The type of one of the client's own pages (plan section 4): from its address, title, main
 * heading and structured data. Pure and tested.
 */
import type { SitePageType } from "./types"
import { hasTerm, words } from "./words"

export type PageTypeInput = {
  path: string
  title?: string | null
  h1?: string | null
  /** schema.org types found in the page's JSON-LD ("BlogPosting", "Service"…). */
  schemaTypes?: string[] | null
  /** The client's served cities, to spot city pages named after them. */
  cities?: string[]
  /** Folders this site uses for its articles, beyond the usual ones ("/briefings/"). */
  articleFolders?: string[]
}

const LEGAL = /\/(privacy|privacy-policy|terms|terms-of-service|terms-and-conditions|terms-of-use|cookies?|cookie-policy|disclaimer|legal|accessibility|gdpr|imprint|impressum|sitemap|refund-policy|returns)(\/|$|\.html?$)/i
/** Pages no keyword is meant for: thank-you pages, archives, search. */
const UTILITY = /^\/(thank-you|thanks|thankyou|404|search|archive|archives|login|account|invitation-expired|unsubscribe|confirm|success|home-page-\d+)(\/|$|\.html?$)/i
const CONTACT = /\/(contact|contact-us|get-in-touch|book|booking|book-now|appointments?|schedule|request-a-quote|get-a-quote|quote|free-quote|estimate)(\/|$|\.html?$)/i
const ABOUT = /\/(about|about-us|our-story|who-we-are|team|our-team|meet-the-team|company|careers?|jobs|testimonials|reviews|clients-reviews|case-studies|case-study|our-work|portfolio)(\/|$|\.html?$)/i
const FAQ = /\/(faq|faqs|questions|frequently-asked-questions|help)(\/|$|\.html?$)/i
const PRICING = /\/(pricing|prices|plans|rates|packages|cost)(\/|$|\.html?$)/i
/** The same folders keyword placement counts as posts, plus a few news-site ones. */
export const ARTICLE_FOLDER =
  /\/(blog|blogs|news|articles?|insights?|resources|posts?|guides?|learn|stories|archive|briefings?|journal|editorial|opinion|analysis|updates|press|press-releases|media-releases|magazine|knowledge|academy|tips|how-to|compare|comparisons?)\/[^/]+/i
const CITY = /\/(locations?|areas?|service-areas?|areas-we-serve|cities|city|near|near-me|offices?|branches)(\/|$)/i
const SERVICE =
  /\/(services?|solutions|what-we-do|our-services|insurance|industries|practice-areas?|treatments?|products?|offerings?|capabilities|specialties|specialities|repairs?|installation)(\/|$|\.html?$)/i

const ARTICLE_SCHEMA = new Set(["article", "blogposting", "newsarticle", "techarticle", "report", "scholarlyarticle", "howto"])
const SERVICE_SCHEMA = new Set(["service", "product", "offer", "financialproduct", "professionalservice", "localbusiness"])

export function pageTypeOf(p: PageTypeInput): SitePageType {
  const path = p.path || "/"
  if (/^\/(index\.(html?|php))?$/i.test(path)) return "home"
  if (LEGAL.test(path)) return "legal"
  if (UTILITY.test(path)) return "other"

  const schema = new Set((p.schemaTypes ?? []).map((t) => t.toLowerCase()))
  if ([...schema].some((t) => ARTICLE_SCHEMA.has(t))) return "article"
  if (ARTICLE_FOLDER.test(path)) return "article"
  if ((p.articleFolders ?? []).some((f) => f && path.toLowerCase().startsWith(`${f.toLowerCase().replace(/\/+$/, "")}/`))) {
    return "article"
  }
  if (/\/20\d\d\/\d{1,2}\//.test(path)) return "article"

  if (CONTACT.test(path)) return "contact"
  if (ABOUT.test(path)) return "about"
  if (FAQ.test(path) || (schema.has("faqpage") && schema.size === 1)) return "faq"
  if (PRICING.test(path)) return "pricing"
  if (CITY.test(path)) return "city"

  const pathWords = words(path.replace(/\.(html?|php|aspx?)$/i, ""))
  if ((p.cities ?? []).some((c) => c.trim() && hasTerm(pathWords, c))) return "city"
  if (SERVICE.test(path)) return "service"
  if ([...schema].some((t) => SERVICE_SCHEMA.has(t))) return "service"

  // A long post-like slug or a question title reads as an article.
  const segments = path.split("/").filter(Boolean)
  const last = (segments[segments.length - 1] ?? "").replace(/\.(html?|php|aspx?)$/i, "")
  const title = `${p.title ?? ""} ${p.h1 ?? ""}`.trim()
  if (/^(how|what|why|when|which|who|is|are|can|do|does|should)\b|\bguide\b|\btips\b|\b\d+\s+(best|ways|things|tips|reasons|steps|ideas)\b/i.test(p.h1 ?? p.title ?? "")) {
    return "article"
  }
  if (last.split(/[-_]+/).filter(Boolean).length >= 7) return "article"
  if (segments.length <= 2 && title) return "service"
  return "other"
}

/**
 * Folders that hold many pages: a site's own article folders ("/briefings/" with 40 pages). Only
 * folders our usual list doesn't know and that look like posts (most slugs 4+ words).
 */
export function articleFoldersOf(paths: string[], min = 8): string[] {
  const groups = new Map<string, string[]>()
  for (const path of paths) {
    const segments = path.split("/").filter(Boolean)
    if (segments.length < 2) continue
    const folder = `/${segments[0]}`
    groups.set(folder, [...(groups.get(folder) ?? []), segments[segments.length - 1]])
  }
  const out: string[] = []
  for (const [folder, slugs] of groups) {
    if (slugs.length < min || ARTICLE_FOLDER.test(`${folder}/x`) || SERVICE.test(folder) || CITY.test(folder)) continue
    const longish = slugs.filter((s) => s.split(/[-_]+/).filter(Boolean).length >= 4).length
    if (longish / slugs.length >= 0.6) out.push(folder)
  }
  return out
}
