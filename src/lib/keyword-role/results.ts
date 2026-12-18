/**
 * Labels each of Google's top 10 results: a business page, an article, a directory, a forum, a
 * video or a reference page (plan section 3c). Pure and tested.
 */
import type { ResultKind, SerpResult } from "./types"

const list = (s: string) => s.split(/\s+/).filter(Boolean)

/** Lists, marketplaces, review and comparison sites, job boards. */
const DIRECTORIES = list(`
  yelp.com yelp.ca yelp.com.au angi.com angieslist.com homeadvisor.com thumbtack.com bbb.org nextdoor.com clutch.co g2.com
  capterra.com getapp.com softwareadvice.com trustpilot.com trustradius.com yellowpages.com yellowpages.ca yellowpages.com.au
  superpages.com manta.com houzz.com porch.com bark.com expertise.com upcity.com goodfirms.co designrush.com sortlist.com
  themanifest.com rankfirms.com techimply.com vendorland.com topdevelopers.co nerdwallet.com policygenius.com valuepenguin.com
  thezebra.com bankrate.com insurify.com moneygeek.com tripadvisor.com zocdoc.com healthgrades.com avvo.com justia.com
  findlaw.com lawyers.com martindale.com indeed.com glassdoor.com ziprecruiter.com monster.com seek.com.au jora.com
  careerone.com.au simplyhired.com upwork.com fiverr.com truelocal.com.au hipages.com.au oneflare.com.au localsearch.com.au
  hotfrog.com hotfrog.com.au brabys.com snupit.co.za cylex.net.au cylex.us.com mapquest.com foursquare.com chamberofcommerce.com
  crunchbase.com zoominfo.com dnb.com opencorporates.com ensun.io f6s.com
`)

/** Places people talk rather than businesses selling. */
const FORUMS = list(`
  reddit.com quora.com facebook.com x.com twitter.com instagram.com threads.net pinterest.com stackexchange.com
  stackoverflow.com hotcopper.com.au whirlpool.net.au mumsnet.com tripadvisor.co.uk
`)

const VIDEO = list("youtube.com youtu.be vimeo.com tiktok.com dailymotion.com twitch.tv")

/** Encyclopedias, governments, schools and stock-quote pages. */
const REFERENCE = list(`
  wikipedia.org wikihow.com britannica.com merriam-webster.com dictionary.com cambridge.org investopedia.com
  finance.yahoo.com marketindex.com.au asx.com.au investing.com marketwatch.com morningstar.com morningstar.com.au
  tradingview.com macrotrends.net companiesmarketcap.com simplywall.st stockanalysis.com marketscreener.com
  listcorp.com intelligentinvestor.com.au statista.com
`)

/** News and magazine sites: their pages are articles. */
const NEWS = list(`
  reuters.com bloomberg.com cnbc.com cnn.com bbc.com bbc.co.uk theguardian.com nytimes.com wsj.com forbes.com
  businessinsider.com abc.net.au smh.com.au afr.com theaustralian.com.au news.com.au mining.com miningweekly.com
  mining-technology.com northernminer.com kitco.com fool.com fool.com.au medium.com substack.com hubspot.com
  entrepreneur.com inc.com techcrunch.com
`)

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  } catch {
    return ""
  }
}

const onList = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`))

const ARTICLE_PATH =
  /\/(blog|blogs|news|articles?|guides?|resources?|insights?|learn|learning|library|magazine|stories|posts?|academy|tips|how-to|advice|knowledge|hub|briefings?|journal|editorial|opinion|analysis|explainers?|wiki|help|faq|questions?)(\/|$)|\/20\d\d\/\d{1,2}\//i

const ARTICLE_TITLE =
  /^(how|what|why|when|which|who|is|are|can|do|does|should|will)\b|\bguide\b|\btips\b|\bideas\b|\bexamples?\b|\bexplained\b|\bchecklist\b|\bvs\.?\b|\bversus\b|everything you need to know|\bwhat is\b|\b\d+\s+(best|top|ways|things|tips|reasons|steps|ideas|examples|mistakes|questions)\b|^(the\s+)?(top|best)\s+\d+\b|\bpros and cons\b|\bmeaning\b|\bdefinition\b|\?$/i

const BUSINESS_PATH =
  /\/(services?|solutions|what-we-do|insurance|locations?|areas?|service-areas?|cities|near-me|products?|pricing|prices|plans|contact(-us)?|about(-us)?|book|booking|quote|get-a-quote|free-quote|estimate|hire|industries|practice-areas?|treatments?|shop|store|menu|agents?|offices?|providers?|doctors?|lawyers?|attorneys?|dentists?|branches)(\/|$|\.html?$)/i

const BUSINESS_TITLE =
  /near (you|me)\b|get a (free )?quote|free (estimate|quote|consultation)|call (us|now|today)|book (now|online|today)|\| ?(official site|home)\b|^home\b/i

/** One result's kind. Our own client's result is labelled the same way. */
export function labelResult(r: Pick<SerpResult, "url" | "domain" | "title" | "breadcrumb">): ResultKind {
  const host = (r.domain ?? hostOf(r.url)).toLowerCase().replace(/^www\./, "")
  let path = "/"
  try {
    path = new URL(r.url).pathname
  } catch {
    // keep "/"
  }
  const title = (r.title ?? "").trim()
  const crumb = (r.breadcrumb ?? "").toLowerCase()

  if (/\/advisor\//.test(path) && host === "forbes.com") return "directory"
  if (onList(host, DIRECTORIES)) return "directory"
  if (onList(host, VIDEO)) return "video"
  if (onList(host, FORUMS) || /^(forum|forums|community|discuss)\./.test(host) || /\/(forum|forums|threads?|community)\//i.test(path)) {
    return "forum"
  }
  if (/linkedin\.com$/.test(host)) return /\/pulse\//.test(path) ? "article" : /\/jobs\//.test(path) ? "directory" : "forum"
  if (onList(host, REFERENCE) || /\.(gov|edu)(\.[a-z]{2})?$/.test(host) || /\.ac\.[a-z]{2}$/.test(host) || /\.gov\.[a-z]{2}$/.test(host)) {
    return "reference"
  }
  if (/google\.[a-z.]+$/.test(host) && /\/finance\//.test(path)) return "reference"
  if (onList(host, NEWS)) return "article"
  if (/\.pdf$/i.test(path)) return "reference"

  const pathArticle = ARTICLE_PATH.test(path) || /› ?(blog|news|articles?|guides?|resources|insights)\b/.test(crumb)
  const titleArticle = ARTICLE_TITLE.test(title)
  if (pathArticle) return "article"

  const segments = path.split("/").filter(Boolean)
  if (segments.length === 0) return titleArticle ? "article" : "business"
  if (BUSINESS_PATH.test(path) || BUSINESS_TITLE.test(title)) return titleArticle && !BUSINESS_PATH.test(path) ? "article" : "business"
  if (titleArticle) return "article"

  // A long hyphenated slug reads like a post title; a short one like a page name.
  const last = segments[segments.length - 1].replace(/\.(html?|php|aspx?)$/i, "")
  const slugWords = last.split(/[-_]+/).filter(Boolean).length
  if (slugWords >= 7) return "article"
  if (segments.length <= 2) return "business"
  return "other"
}

export type ShapeCounts = Record<ResultKind, number>

export function emptyCounts(): ShapeCounts {
  return { business: 0, article: 0, directory: 0, forum: 0, video: 0, reference: 0, other: 0 }
}

/** Counts by kind over the top 10 (each address once). */
export function countKinds(kinds: ResultKind[]): ShapeCounts {
  const counts = emptyCounts()
  for (const k of kinds.slice(0, 10)) counts[k]++
  return counts
}
