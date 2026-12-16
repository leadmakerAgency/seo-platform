import assert from "node:assert/strict"
import { test } from "node:test"

import { compileKeywords, findKeywords, foldPlural, quoteAround, stemWord } from "@/lib/keyword-match/match"
import { addressBlocks, emptyPageText, matchPage, usedALot } from "@/lib/keyword-match/zones"

/** "exact", "close" or "none": the best level of `phrase` in `text`. */
function level(phrase, text, lang) {
  const found = findKeywords(text, compileKeywords([{ id: "k", phrase }], lang), lang)
  return found.some((m) => m.level === "exact") ? "exact" : found.length ? "close" : "none"
}

const CASES = [
  // Exact: case, punctuation, accents, plurals, possessives.
  ["car insurance phoenix", "the best car insurance Phoenix drivers can get", "exact"],
  ["car insurance phoenix", "Car-Insurance, Phoenix", "exact"],
  ["car insurance phoenix", "CAR INSURANCE PHOENIX", "exact"],
  ["Car Insurance Phoenix", "car  insurance\u00a0phoenix", "exact"],
  ["car insurance", "Cars insurance", "exact"],
  ["insurance quote", "Get insurance quotes today", "exact"],
  ["insurance quotes", "Get an insurance quote today", "exact"],
  ["insurance company", "We compare insurance companies.", "exact"],
  ["plumber", "The plumber's van", "exact"],
  ["plumber", "The plumber’s van", "exact"],
  ["plumbers phoenix", "Your plumber, Phoenix", "exact"],
  ["cafe menu", "Our café menu", "exact"],
  ["café menu", "Our cafe menu", "exact"],
  ["home & auto insurance", "Home and auto insurance", "exact"],
  ["home and auto insurance", "Home & auto insurance", "exact"],
  ["email marketing", "e-mail marketing works", "exact"],
  ["e-mail marketing", "email marketing works", "exact"],
  ["e mail marketing", "Email marketing works", "exact"],
  ["on-page seo", "on page SEO", "exact"],
  ["401k rollover", "a 401(k) rollover", "exact"],
  ["us visa", "U.S. visa rules", "exact"],
  ["niche markets", "a niche market", "exact"],
  ["cookie policy", "cookies policy", "exact"],
  ["box truck insurance", "box trucks insurance", "exact"],
  ["boxes", "one box", "exact"],
  ["life insurance for seniors", "Life insurance for seniors, explained", "exact"],
  ["insurance agent st louis", "An insurance agent St. Louis trusts", "exact"],
  ["hire virtual assistant", "Hire Virtual Assistants fast", "exact"],
  ["“term life”", "term life cover", "exact"],
  ["24/7 plumber", "a 24/7 plumber", "exact"],
  ["sdr as a service", "SDR-as-a-service", "exact"],
  ["b2b lead generation", "B2B lead generation", "exact"],
  ["lead generation", "Leads generation", "exact"],
  ["near me plumber", "near me plumber", "exact"],

  // Close: every important word in one sentence, any order, word forms.
  ["car insurance phoenix", "insurance for your car in Phoenix", "close"],
  ["car insurance phoenix", "Car insurance in Phoenix", "close"],
  ["plumber near me", "Call a plumber today", "close"],
  ["best plumber phoenix", "A Phoenix plumber you can trust", "close"],
  ["insured drivers", "We insure every driver", "close"],
  ["insure a car", "insuring cars since 1990", "close"],
  ["roofing contractor", "contractors for your roof", "close"],
  ["hire sdr", "We are hiring SDRs", "close"],
  ["hiring sdr", "How to hire an SDR", "close"],
  ["shop insurance", "Insurance for shopping", "close"],
  ["life insurance for seniors", "Seniors often ask about life insurance", "close"],
  ["gold mining", "Where gold is mined", "close"],
  ["sr22 insurance arizona", "Arizona drivers with an SR-22 need insurance", "close"],
  ["buying a home", "How to buy your home", "close"],
  ["car leasing", "Lease a car", "close"],
  ["insurance pricing", "The price of insurance", "close"],
  ["tempe car insurance", "We sell car insurance across Mesa and Tempe", "close"],

  // Not present.
  ["car insurance phoenix", "car insurance in Arizona", "none"],
  ["car insurance phoenix", "We sell car insurance. Phoenix is hot.", "none"],
  ["car insurance phoenix", "We sell car insurance! Phoenix is hot.", "none"],
  ["car insurance", "carinsurancebroker", "none"],
  ["mining near me", "Wednesday · 5 min read", "none"],
  ["hiring sdr", "Hi from an SDR", "none"],
  ["car rental", "We care about rentals", "none"],
  ["seo", "Seoul is a city", "none"],
  ["seo", "museology", "none"],
  ["new car", "News about a car show", "none"],
  ["life insurance", "lifelike insurance", "none"],
  ["insurance", "Visit https://example.com/insurance now", "none"],
  ["car insurance", "Visit www.car-insurance.com now", "none"],
  ["car insurance", "Write to hi@car-insurance.com", "none"],
  ["car insurance", "Try car-insurance.com today", "none"],
  ["plumber", "plumbing", "none"],
  ["term life insurance", "long-term insurance", "none"],
  ["business", "busy", "none"],
  ["gas", "ga", "none"],
  ["near me", "a shop near the station", "none"],
  ["best", "better", "none"],
  ["", "anything", "none"],
  ["!!!", "anything!!!", "none"],
  ["car insurance", "", "none"],
]

for (const [phrase, text, want] of CASES) {
  test(`"${phrase}" in "${text}" is ${want}`, () => assert.equal(level(phrase, text), want))
}

const LANG_CASES = [
  ["es", "seguro de auto", "Seguros de auto baratos", "exact"],
  ["es", "seguro auto", "un seguro para tu auto", "close"],
  ["de", "autoversicherung münchen", "Autoversicherung in München", "close"],
  ["fr", "assurance auto", "Assurance auto à Paris", "exact"],
  ["pt-BR", "seguro de carro", "O seguro de carros", "exact"],
  ["en-US", "car insurance", "Car insurance", "exact"],
  ["ru", "купить дом", "Купить дом", "exact"],
  ["el", "ασφάλεια", "Ασφαλεια αυτοκινήτου", "exact"],
]
for (const [lang, phrase, text, want] of LANG_CASES) {
  test(`${lang}: "${phrase}" in "${text}" is ${want}`, () => assert.equal(level(phrase, text, lang), want))
}

test("a word and its plural always meet", () => {
  const pairs = "car cars,quote quotes,company companies,movie movies,box boxes,cache caches,niche niches,class classes,house houses,service services,agency agencies,wish wishes,church churches,lead leads,day days,tie ties,address addresses,business businesses,menu menus,bonus bonuses,woman women"
  for (const pair of pairs.split(",")) {
    const [a, b] = pair.split(" ")
    assert.equal(foldPlural(a), foldPlural(b), pair)
  }
})

test("stems keep different words apart", () => {
  for (const [a, b] of [["king", "k"], ["need", "ne"], ["string", "str"], ["new", "news"], ["plumber", "plumbing"], ["speed", "spe"]]) {
    assert.notEqual(stemWord(a), stemWord(b), `${a} / ${b}`)
  }
})

test("offsets point at the original text", () => {
  const text = "Ça va: Café  MENUS, https://x.com/cafe-menu and cafe menu."
  const found = findKeywords(text, compileKeywords([{ id: "k", phrase: "cafe menu" }]))
  assert.deepEqual(found.map((m) => text.slice(m.start, m.end)), ["Café  MENUS", "cafe menu"])
})

test("close matches return each word, in the tightest place", () => {
  const text = "Car owners in Mesa need cover, but car insurance for Mesa is cheap"
  const [m] = findKeywords(text, compileKeywords([{ id: "k", phrase: "mesa car insurance" }]))
  assert.equal(m.level, "close")
  assert.deepEqual(m.parts.map((p) => text.slice(p.start, p.end)), ["car", "insurance", "Mesa"])
})

test("a hyphenated word is marked whole", () => {
  const text = "Arizona insurance for SR-22 drivers"
  const [m] = findKeywords(text, compileKeywords([{ id: "k", phrase: "sr22 insurance" }]))
  assert.deepEqual(m.parts.map((p) => text.slice(p.start, p.end)), ["insurance", "SR-22"])
})

test("one sentence never counts as exact and close at once", () => {
  const text = "Car insurance is insurance for your car. Insurance for a car is needed."
  const found = findKeywords(text, compileKeywords([{ id: "k", phrase: "car insurance" }]))
  assert.deepEqual(found.map((m) => m.level), ["exact", "close"])
})

test("words far apart in a wall of text are not a close match", () => {
  assert.equal(level("car phoenix", `car ${"word ".repeat(40)}phoenix`), "none")
  assert.equal(level("car phoenix", `car ${"word ".repeat(10)}phoenix`), "close")
})

test("overlapping keywords are each counted", () => {
  const ks = compileKeywords([{ id: "a", phrase: "car insurance" }, { id: "b", phrase: "cheap car insurance phoenix" }])
  const found = findKeywords("Cheap car insurance Phoenix", ks)
  assert.deepEqual(found.map((m) => [m.id, m.level]), [["b", "exact"], ["a", "exact"]])
})

test("repeats are counted and don't overlap", () => {
  assert.equal(findKeywords("seo seo seo", compileKeywords([{ id: "k", phrase: "seo seo" }])).length, 1)
  assert.equal(findKeywords("seo, SEO and seo", compileKeywords([{ id: "k", phrase: "seo" }])).length, 3)
})

test("quotes are short and cut at words", () => {
  const text = `${"alpha ".repeat(60)}car insurance ${"omega ".repeat(60)}`.trim()
  const at = text.indexOf("car")
  const q = quoteAround(text, at, at + 13)
  assert.ok(q.length <= 166, String(q.length))
  assert.match(q, /^… alpha .*car insurance .*omega …$/)
  assert.equal(quoteAround("Car insurance", 0, 13), "Car insurance")
})

test("address parts are separate blocks", () => {
  assert.deepEqual(addressBlocks("/insurance/car-insurance-phoenix.html?x=1"), ["insurance", "car insurance phoenix"])
  assert.deepEqual(addressBlocks("/"), [])
  assert.deepEqual(addressBlocks("/%E0%A4%A"), ["%E0%A4%A"])
})

test("a page's keywords are counted per place", () => {
  const page = {
    ...emptyPageText(),
    seoTitle: "Car Insurance Phoenix | Acme",
    meta: "Insurance for your car in Phoenix.",
    h1: ["Car insurance Phoenix"],
    headings: ["Why us"],
    text: ["Welcome to Acme.", `${"word ".repeat(120)}car insurance phoenix`],
    alts: [],
  }
  const ks = compileKeywords([{ id: "k", phrase: "car insurance phoenix" }, { id: "z", phrase: "boat insurance" }])
  const [hit, ...rest] = matchPage(page, ks, { path: "/car-insurance-phoenix/", inbound: ["car insurance Phoenix"] })
  assert.equal(rest.length, 0)
  assert.equal(hit.level, "exact")
  assert.deepEqual(hit.zones, {
    address: { exact: 1, close: 0 },
    seo_title: { exact: 1, close: 0 },
    meta: { exact: 0, close: 1 },
    h1: { exact: 1, close: 0 },
    text: { exact: 1, close: 0 },
    inbound: { exact: 1, close: 0 },
  })
  assert.equal(hit.early, false)
  assert.equal(hit.quotes[0].zone, "text")
  assert.ok(hit.quotes.length <= 3)
})

test("the first 100 words", () => {
  const ks = compileKeywords([{ id: "k", phrase: "car insurance" }])
  const at = (n) => matchPage({ ...emptyPageText(), text: [`${"word ".repeat(n)}car insurance`] }, ks)[0].early
  assert.equal(at(98), true)
  assert.equal(at(99), false)
})

test("the repetition note", () => {
  assert.equal(usedALot(3, 2, 200), false)
  assert.equal(usedALot(4, 2, 1000), false)
  assert.equal(usedALot(20, 2, 1000), true)
})

test("a long article with many keywords is fast", () => {
  const text = "We compare car insurance and home insurance for drivers in Phoenix and Mesa every single day. ".repeat(4)
  const ks = compileKeywords(Array.from({ length: 60 }, (_, i) => ({ id: String(i), phrase: `keyword number ${i} phoenix` })))
  const start = performance.now()
  for (let i = 0; i < 100; i++) findKeywords(text, ks)
  const ms = performance.now() - start
  assert.ok(ms < 1500, `${ms} ms`)
})
