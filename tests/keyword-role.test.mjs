import assert from "node:assert/strict"
import { test } from "node:test"

import { decideRole } from "@/lib/keyword-role/decide"
import { articleFoldersOf, pageTypeOf } from "@/lib/keyword-role/page-type"
import { labelResult } from "@/lib/keyword-role/results"
import { suggestedRows } from "@/features/keyword-roles/terms"
import { brandMatch, findTerm, onTopic, wordingOf, words } from "@/lib/keyword-role/words"

// ---------------------------------------------------------------------------
// Labelling Google's results (plan 3c). Real results from serp_result_cache and client sites.
// ---------------------------------------------------------------------------

const RESULTS = [
  ["https://www.yelp.com/biz/red-desert-insurance-glendale", "Red Desert Insurance - Glendale", "directory"],
  ["https://www.angi.com/companylist/us/az/phoenix/roofing.htm", "THE 10 BEST Roofers in Phoenix", "directory"],
  ["https://www.nerdwallet.com/article/insurance/cheap-car-insurance-arizona", "Cheapest Car Insurance in Arizona", "directory"],
  ["https://www.forbes.com/advisor/car-insurance/arizona/", "Best Car Insurance In Arizona", "directory"],
  ["https://www.seek.com.au/mining-jobs", "Mining Jobs in All Australia", "directory"],
  ["https://www.rankfirms.com/agency/web-development-companies/usa/", "Top 10 Website Development Companies in USA | 2026", "directory"],
  ["https://www.reddit.com/r/Insurance/comments/abc/is_renters_insurance_worth_it/", "Is renters insurance worth it?", "forum"],
  ["https://www.quora.com/Which-is-the-best-web-development-company-in-USA-2024", "Which is the best web development company in USA 2024?", "forum"],
  ["https://www.youtube.com/watch?v=wLuHa5ARJC8", "Ep. 14: How To Analyze A Stock (For Beginners)", "video"],
  ["https://en.wikipedia.org/wiki/Lists_of_companies_of_the_United_States_by_state", "Lists of companies of the United States", "reference"],
  ["https://www.usa.gov/agencies/small-business-administration", "Small Business Administration (SBA)", "reference"],
  ["https://www.marketindex.com.au/asx/evn", "Evolution Mining (ASX:EVN) Share Price", "reference"],
  ["https://www.google.com/finance/quote/EVN:ASX", "Evolution Mining Ltd (EVN) Stock Price", "reference"],
  ["https://www.investopedia.com/terms/t/technicalanalysis.asp", "Master Technical Analysis", "reference"],
  ["https://www.abc.net.au/news/2026-11-02/evolution-mining-profit/123", "Evolution Mining profit jumps", "article"],
  ["https://www.crystalinfoway.com/blogs/view/top-10-web-development-companies-in-the-usa", "Top 10 Web Development Companies in the USA", "article"],
  ["https://www.devx.com/coding/top-14-web-development-agencies-in-us-of-2025/", "Top 14 Web Development Agencies In US Of 2025 - DevX", "article"],
  ["https://yannis.ca/15-top-web-development-companies-in-the-u-s/", "15 Top Web Development Companies in the U.S.", "article"],
  ["https://traderhq.com/stock-analysis-guide/", "Stock Analysis Guide (2026): Pro Framework", "article"],
  ["https://money.com/how-to-invest-in-2021/", "How to Start Investing: Your Guide to Today's Wild Markets", "article"],
  ["https://www.southafricasdr.com/blog/africa-sdr-guide-for-sales-development-representatives/", "Africa SDR guide", "article"],
  ["https://reddesertinsurance.com/", "Red Desert Insurance | Glendale AZ Insurance Agency", "business"],
  ["https://reddesertinsurance.com/atv-insurance-agent-glendale-az/", "ATV Insurance Agent in Glendale, AZ", "business"],
  ["https://www.statefarm.com/agent/us/az/glendale/john-smith-abc123", "John Smith - State Farm Insurance Agent in Glendale, AZ", "business"],
  ["https://www.southafricasdr.com/services/appointment-setting/", "Appointment Setting Services", "business"],
  ["https://www.acmeplumbing.com/contact-us", "Contact Acme Plumbing", "business"],
  ["https://miningdirectory.org/", "MiningDirectory.org: Home Page", "business"],
  ["https://www.tedshield.com/life-insurance-for-seniors", "Life Insurance for Seniors", "business"],
]

test("labels each result", () => {
  for (const [url, title, kind] of RESULTS) {
    assert.equal(labelResult({ url, domain: null, title, breadcrumb: null }), kind, `${url} → ${kind}`)
  }
})

// ---------------------------------------------------------------------------
// Wording, brand, topic
// ---------------------------------------------------------------------------

test("reads the wording", () => {
  const w = wordingOf("How much is car insurance?")
  assert.ok(w.question)
  assert.deepEqual(w.article, ["how much"])
  assert.ok(wordingOf("plumber near.me").nearMe)
  assert.ok(wordingOf("Plumbing Companies Phoenix").page.includes("company"))
  assert.ok(wordingOf("evolution mining share price").article.includes("share price"))
  assert.deepEqual(wordingOf("renters insurance glendale").article, [])
  assert.deepEqual(wordingOf("renters insurance glendale").page, [])
})

test("spots the brand only in order", () => {
  const brand = ["South Africa SDR", "southafricasdr"]
  assert.ok(brandMatch("south africa sdr reviews", brand))
  assert.ok(brandMatch("southafricasdr.com", brand))
  assert.ok(!brandMatch("sdr south africa", brand))
  assert.ok(!brandMatch("insurance", ["AZ"]))
})

test("knows what is on topic", () => {
  const terms = { brand: [], services: [{ name: "Junior Mining News", synonyms: [] }], cities: [], topics: ["mining", "asx mining stocks"], domain: null }
  assert.ok(onTopic("evolution mining share price", terms))
  assert.ok(onTopic("employment in mining", terms))
  assert.ok(!onTopic("best pizza sydney", terms))
  assert.ok(onTopic("anything", { brand: [], services: [], cities: [], topics: [], domain: null }))
})

// ---------------------------------------------------------------------------
// The decision (plan 3d)
// ---------------------------------------------------------------------------

const RD = {
  brand: ["Red Desert Insurance", "reddesertinsurance"],
  services: [
    { name: "Insurance agency", synonyms: ["insurance agent", "insurance agents"], isMain: true },
    { name: "Auto insurance", synonyms: ["car insurance"] },
    { name: "Home insurance", synonyms: ["homeowners insurance"] },
    { name: "Renters insurance", synonyms: [] },
    { name: "ATV insurance", synonyms: [] },
  ],
  cities: [
    { name: "Glendale", synonyms: [], isMain: true },
    { name: "Peoria", synonyms: [] },
    { name: "Scottsdale", synonyms: [] },
  ],
  topics: ["insurance"],
  domain: "reddesertinsurance.com",
}

const URLS = {
  business: (i) => [`https://agency${i}.com/services/auto-insurance`, `Auto Insurance Agency ${i}`],
  article: (i) => [`https://site${i}.com/blog/how-car-insurance-works-${i}`, `How car insurance works (${i})`],
  directory: (i) => [`https://www.yelp.com/search?x=${i}`, `Top insurance agents ${i}`],
  forum: (i) => [`https://www.reddit.com/r/insurance/${i}`, `Question ${i}`],
  video: (i) => [`https://www.youtube.com/watch?v=${i}`, `Video ${i}`],
  reference: (i) => [`https://en.wikipedia.org/wiki/Topic_${i}`, `Topic ${i}`],
}

/** A results page: "b6 a2 d2" = 6 business pages, 2 articles, 2 directories. */
function serp(spec, pack = null, paa = false) {
  const keys = { b: "business", a: "article", d: "directory", f: "forum", v: "video", r: "reference" }
  const top = []
  for (const part of spec.split(" ").filter(Boolean)) {
    const kind = keys[part[0]]
    for (let n = 0; n < Number(part.slice(1)); n++) {
      const [url, title] = URLS[kind](top.length + 1)
      top.push({ rank: top.length + 1, url, domain: null, title, breadcrumb: null })
    }
  }
  return { localPackAt: pack, peopleAlsoAsk: paa, featuredSnippet: false, top }
}

const CASES = [
  // phrase, serp, dfs intent, role, page, confidence
  ["car insurance glendale", serp("b6 d2 a2", 1), "commercial", "service", "Auto insurance", "high"],
  ["insurance agent near me", serp("b5 d3 a2", 1), null, "home", "Insurance agency", "high"],
  ["auto insurance peoria", serp("b6 d2 a2", 2), null, "city", "Peoria", "high"],
  ["how much is car insurance in arizona", serp("a7 d2 f1", null, true), "informational", "article", "Auto insurance", "high"],
  ["car insurance vs renters insurance", serp("a6 r2 v2"), null, "article", "Auto insurance", "high"],
  ["red desert insurance phone number", serp("b3 d5 a2"), null, "contact", null, "high"],
  ["red desert insurance", null, null, "home", null, "high"],
  ["reddesertinsurance glendale", null, null, "home", null, "high"],
  ["best pizza glendale", serp("b8 d2", 1), null, "off_topic", null, "medium"],
  ["cheap car insurance glendale", serp("b4 a5 d1", 3), null, "mixed", "Auto insurance", "low"],
  ["what is renters insurance", null, "informational", "article", "Renters insurance", "medium"],
  ["renters insurance glendale", null, "informational", "service", "Renters insurance", "low"],
  ["insurance scottsdale", null, null, "city", "Scottsdale", "low"],
  ["is renters insurance worth it", serp("b6 d2 a2", 1), null, "faq", "Renters insurance", "medium"],
  // Wording says guide but Google shows businesses: Google wins, with less confidence.
  ["car insurance tips glendale", serp("b6 d2 a2", 1), null, "service", "Auto insurance", "medium"],
  // A page keyword that names none of the client's services can't be high.
  ["insurance glendale az", serp("b6 d3 a1", 1), null, "home", "Insurance agency", "high"],
  // "Insurance agency" isn't named: next to "Auto insurance", "agency" is what sets it apart.
  ["umbrella insurance", serp("b7 a3"), null, "home", "Insurance agency", "medium"],
  // Too few results to read: fall back to the wording.
  ["how to file an insurance claim", serp("a3"), null, "article", "Insurance agency", "medium"],
]

test("decides each role", () => {
  for (const [phrase, s, intent, role, page, confidence] of CASES) {
    const d = decideRole({ phrase, terms: RD, serp: s, dfsIntent: intent })
    assert.equal(d.role, role, `${phrase}: role ${d.role} (${d.reason})`)
    assert.equal(d.page, page, `${phrase}: page`)
    assert.equal(d.confidence, confidence, `${phrase}: confidence (${d.reason})`)
    assert.ok(d.reason.length > 10 && d.reason.length <= 400, `${phrase}: reason`)
  }
})

const SDR = {
  brand: ["South Africa SDR", "southafricasdr"],
  services: [
    { name: "SDR Services", synonyms: ["sales development"], isMain: true },
    { name: "Appointment Setting", synonyms: [] },
    { name: "Technical Support", synonyms: [] },
    { name: "Customer Service", synonyms: [] },
  ],
  cities: [{ name: "Phoenix", synonyms: [], isMain: true }],
  topics: ["appointment setting", "sdr services"],
  domain: "southafricasdr.com",
}

test("DataForSEO's label doesn't decide a service keyword", () => {
  // DataForSEO calls this informational; for an SDR company it's their main service.
  const d = decideRole({ phrase: "sdr south africa", terms: SDR, serp: null, dfsIntent: "informational" })
  assert.equal(d.group, "page")
  assert.equal(d.role, "home")
  assert.equal(d.page, "SDR Services")
  const s = decideRole({ phrase: "appointment setting services", terms: SDR, serp: serp("b6 d3 a1"), dfsIntent: "informational" })
  assert.equal(s.role, "service")
  assert.equal(s.page, "Appointment Setting")
  assert.equal(s.confidence, "high")
})

const MB = {
  brand: ["Market Beacon Report", "marketbeaconreport"],
  services: [{ name: "Junior Mining News", synonyms: [], isMain: true }],
  cities: [{ name: "Sydney", synonyms: [], isMain: true }],
  topics: ["junior mining news", "mining", "asx mining stocks", "gold stocks"],
  domain: "marketbeaconreport.com",
}

test("a news site's share price keyword is an article", () => {
  const top = [
    ["https://www.marketindex.com.au/asx/evn", "Evolution Mining (ASX:EVN) Share Price"],
    ["https://www.google.com/finance/quote/EVN:ASX", "Evolution Mining Ltd"],
    ["https://www.asx.com.au/markets/company/evn", "EVN"],
    ["https://au.finance.yahoo.com/quote/EVN.AX/", "Evolution Mining Limited (EVN.AX)"],
    ["https://www.listcorp.com/asx/evn/evolution-mining-limited", "Evolution Mining"],
    ["https://www.fool.com.au/tickers/asx-evn/", "Evolution Mining shares"],
    ["https://evolutionmining.com.au/", "Evolution Mining"],
    ["https://www.morningstar.com.au/investments/security/ASX/EVN", "EVN"],
  ].map(([url, title], i) => ({ rank: i + 1, url, domain: null, title, breadcrumb: null }))
  const d = decideRole({
    phrase: "evolution mining share price",
    terms: MB,
    serp: { localPackAt: null, peopleAlsoAsk: true, featuredSnippet: false, top },
    dfsIntent: null,
  })
  assert.equal(d.role, "article")
  assert.equal(d.confidence, "high")
  assert.equal(d.evidence.serp.counts.reference, 6)
})

test("listicle results make 'best X in place' an article", () => {
  const top = [
    ["https://www.crystalinfoway.com/blogs/view/top-10-web-development-companies-in-the-usa", "Top 10 Web Development Companies in the USA"],
    ["https://www.rankfirms.com/agency/web-development-companies/usa/", "Top 10 Website Development Companies in USA"],
    ["https://www.devx.com/coding/top-14-web-development-agencies-in-us-of-2025/", "Top 14 Web Development Agencies In US Of 2025"],
    ["https://www.zygobit.com/blogs/top-20-node-js-web-development-companies-in-the-usa", "Application error"],
    ["https://www.techimply.com/services/web-development/united-states", "Top 10 Web Development Companies in USA"],
    ["https://www.beetlebeetle.com/post/top-web-development-agency-usa", "Top Web Development Companies in the USA 2025"],
    ["https://www.quora.com/Which-is-the-best-web-development-company-in-USA-2024", "Which is the best web development company in USA 2024?"],
    ["https://yannis.ca/15-top-web-development-companies-in-the-u-s/", "15 Top Web Development Companies in the U.S."],
    ["https://a2zdevcenter.com/top-web-app-development-companies-usa/", "Top 10 Web App Development Companies In The USA (2026)"],
    ["https://vendorland.com/companies/web-development/us", "Top Web Development Companies in the United States"],
  ].map(([url, title], i) => ({ rank: i + 1, url, domain: null, title, breadcrumb: null }))
  const terms = { brand: [], services: [{ name: "Web development", synonyms: [], isMain: true }], cities: [], topics: [], domain: null }
  const d = decideRole({ phrase: "best web development united states", terms, serp: { localPackAt: null, peopleAlsoAsk: false, featuredSnippet: false, top }, dfsIntent: "commercial" })
  assert.equal(d.role, "article")
  assert.match(d.reason, /articles/)
})

test("marks the client's own result", () => {
  const s = serp("b5 a5", 1)
  s.top[2] = { rank: 3, url: "https://www.reddesertinsurance.com/auto-insurance/", domain: "www.reddesertinsurance.com", title: "Auto insurance", breadcrumb: null }
  const d = decideRole({ phrase: "car insurance glendale", terms: RD, serp: s, dfsIntent: null })
  assert.ok(d.evidence.serp.top[2].own)
  assert.ok(!d.evidence.serp.top[0].own)
})

// ---------------------------------------------------------------------------
// The client's own pages (plan 4). Real paths from the six sites.
// ---------------------------------------------------------------------------

const PAGES = [
  ["/", null, "home"],
  ["/about/", "About us", "about"],
  ["/atv-insurance-agent-avondale-az/", "ATV Insurance Agent in Avondale, AZ", "city"],
  ["/blog/monsoon-checklist/", "Monsoon checklist", "article"],
  ["/briefings/asx-mining-companies-australia-guide", "ASX mining companies", "article"],
  ["/2026/12/07/the-importance-of-taking-breaks/", "The importance of taking breaks", "article"],
  ["/compare/south-africa-vs-india/", "South Africa vs India", "article"],
  ["/case-studies/fintech-appointment-setting/", "Fintech appointment setting", "about"],
  ["/services/appointment-setting/", "Appointment setting", "service"],
  ["/industries/accounting/", "Accounting", "service"],
  ["/life-insurance-for-seniors", "Life Insurance for Seniors", "service"],
  ["/faq", "FAQ", "faq"],
  ["/contact/", "Contact", "contact"],
  ["/privacy-policy/", "Privacy", "legal"],
  ["/thank-you", "Thanks", "other"],
  ["/pricing", "Pricing", "pricing"],
  ["/locations/scottsdale/", "Scottsdale", "city"],
  ["/how-to-choose-an-insurance-agent/", "How to choose an insurance agent", "article"],
]

test("types each page", () => {
  for (const [path, title, type] of PAGES) {
    assert.equal(pageTypeOf({ path, title, h1: title, cities: ["Glendale", "Avondale", "Peoria"] }), type, `${path} → ${type}`)
  }
  assert.equal(pageTypeOf({ path: "/our-thinking/x", title: "x", schemaTypes: ["BlogPosting"] }), "article")
  assert.equal(pageTypeOf({ path: "/reports/a", title: "a", articleFolders: ["/reports"] }), "article")
})

test("finds a site's own article folders", () => {
  const paths = Array.from({ length: 10 }, (_, i) => `/dispatches/mining-company-raises-capital-number-${i}`)
  assert.deepEqual(articleFoldersOf([...paths, "/about", "/services/a", "/services/b"]), ["/dispatches"])
  assert.deepEqual(articleFoldersOf(Array.from({ length: 10 }, (_, i) => `/team/person-${i}`)), [])
})

// ---------------------------------------------------------------------------
// Services that differ only by a generic word, and search locations that aren't cities.
// ---------------------------------------------------------------------------

const term = (name, synonyms = []) => ({ name, synonyms, isMain: false })
const RED_DESERT = ["Motorcycle Insurance", "Auto Insurance", "Business Insurance", "Insurance", "Condo Insurance", "Renters Insurance", "Life Insurance", "Homeowners Insurance"].map((n) => term(n))
const serviceOf = (keyword, services = RED_DESERT) => findTerm(words(keyword), services)?.name ?? null

test("a generic word that tells two services apart counts", () => {
  assert.equal(serviceOf("business insurance glendale az"), "Business Insurance")
  assert.equal(serviceOf("small business insurance"), "Business Insurance")
  assert.equal(serviceOf("car insurance glendale az"), "Insurance")
  assert.equal(serviceOf("insurance agent peoria az"), "Insurance")
  assert.equal(serviceOf("renters insurance glendale az"), "Renters Insurance")
  assert.equal(serviceOf("auto insurance quotes"), "Auto Insurance")
  assert.equal(serviceOf("car insurance", [...RED_DESERT.filter((s) => s.name !== "Auto Insurance"), term("Auto Insurance", ["car insurance"])]), "Auto Insurance")
})

test("a generic word is still ignored when nothing else shares the rest", () => {
  assert.equal(serviceOf("sdr outsourcing", [term("SDR Services"), term("Appointment Setting")]), "SDR Services")
  assert.equal(serviceOf("insurance quote", [term("Business Insurance")]), "Business Insurance")
})

test("only city-level search locations become cities", () => {
  const src = { clientName: "", website: null, businessName: null, city: null, serviceAreas: [], primaryCategory: null, otherCategories: [], services: [], topicTerms: [], brandTerms: [], lang: "en" }
  const cities = (markets) => suggestedRows({ ...src, markets }).filter((r) => r.kind === "city").map((r) => r.name)
  assert.deepEqual(cities(["Arizona,United States", "United States"]), [])
  assert.deepEqual(cities(["Phoenix,Arizona,United States", "Arizona,United States"]), ["Phoenix"])
})
