import assert from "node:assert/strict"
import { test } from "node:test"

import { buildSearchPlan } from "@/features/backlinks/search-plan"

// The active footprints of migrations 0032–0129: template | scope | reach | buyer | site type | priority | tab.
const L = ["local"], W = ["national", "global"], ALL = ["local", "national", "global"]
const B2B = ["b2b", "both"], B2C = ["b2c", "both"], ANY = ["b2b", "b2c", "both"]
const footprints = [
  ["{place} business directory", "geo", L, ANY, "directories", 10],
  ["add your business {place}", "geo", L, ANY, "directories", 11],
  ["{place} chamber of commerce", "geo", L, ANY, "associations", 13],
  ["{place} community news", "geo", L, ANY, "local_news", 16],
  ["{place} community sponsorship", "geo", L, ANY, "sponsorships", 18],
  ["{place} neighborhood association", "geo", L, B2C, "associations", 20],
  ["{service} {place} directory", "service", L, ANY, "directories", 20],
  ["best {service} {place}", "service", L, ANY, "directories", 21],
  ["{industry} association {state}", "industry", ALL, ANY, "associations", 30],
  ["{industry} directory", "industry", ALL, ANY, "directories", 31],
  ["{place} {topic} association", "topic", L, ANY, "associations", 20],
  ["best {topic} {place}", "topic", L, B2C, "review_platforms", 30],
  ["{topic} {place} magazine", "topic", L, ANY, "local_news", 40],
  ["{topic} resources", "topic", W, ANY, "resource_pages", 30],
  ["{topic} directory", "topic", W, ANY, "directories", 32],
  ["best {topic} companies", "topic", W, ANY, "review_platforms", 34],
  ["{topic} podcast", "topic", W, ANY, "podcasts", 40],
  ["{topic} newsletter", "topic", W, ANY, "niche_blogs", 50],
  ["top {service} companies", "buyer", ALL, B2B, "review_platforms", 10],
  ["{industry} trade publication", "buyer", W, B2B, "niche_blogs", 20],
  ["{topic} association", "buyer", W, B2B, "associations", 25],
  ["{topic} conference", "buyer", W, B2B, "sponsorships", 30],
  ["{topic} blog {place}", "topic", L, ANY, "niche_blogs", 10, "weekly"],
  ["{topic} blog", "topic", W, ANY, "niche_blogs", 10, "weekly"],
  ["{topic} write for us", "topic", ALL, ANY, "guest_posts", 20, "weekly"],
  ["{topic} forum", "topic", ALL, ANY, "communities", 45, "weekly"],
  ["{topic} community", "topic", ALL, ANY, "communities", 55, "weekly"],
  ["{topic} subreddit", "topic", ALL, ANY, "communities", 60, "weekly"],
  ["{topic} facebook group {place}", "topic", ALL, ANY, "communities", 61, "weekly"],
  ["{topic} community {place}", "topic", ALL, ANY, "communities", 62, "weekly"],
  ["{topic} quora space", "topic", ALL, ANY, "communities", 63, "weekly"],
  ["{topic} medium publication", "topic", ALL, ANY, "guest_posts", 64, "weekly"],
  ["{topic} linkedin group", "topic", W, B2B, "communities", 65, "weekly"],
  ["{topic} pinterest board", "topic", ALL, B2C, "communities", 66, "weekly"],
  ["{industry} blog write for us", "industry", ALL, ANY, "guest_posts", 32, "weekly"],
].map(([template, scope, reach, buyer, site_type, priority, links = "onetime"], i) => ({
  id: `f${i}`, template, scope, reach, buyer, offering: ["services", "software", "products"], site_type, priority, links,
}))

const site_types = [...new Set(footprints.map((f) => f.site_type))]
const place = (id, kind, searchName, regionName = null) => ({ id, label: searchName, kind, searchName, regionName })
const brief = (over) => ({ reach: ["national"], buyer: ["b2b"], offering: ["services"], site_types, core_topics: [], adjacent_topics: [], ...over })

const clients = {
  mixed: {
    brief: brief({
      reach: ["local", "national"],
      core_topics: ["telemarketing", "digital marketing", "virtual assistants", "appointment setting", "lead generation"],
      adjacent_topics: ["google ads", "seo", "small business", "b2b sales"],
    }),
    places: [place("ph", "country", "philippines"), place("mm", "region", "metro manila", "Metro Manila"), place("tg", "city", "taguig philippines", "Metro Manila")],
    services: ["SDR & BDR Services", "Virtual Assistants", "Google Ads"],
    industry: "Lead Generation",
  },
  global: {
    brief: brief({
      reach: ["global"],
      core_topics: ["virtual assistant services", "technical support outsourcing", "offshore staffing", "customer service outsourcing", "data entry outsourcing"],
    }),
    places: ["australia", "canada", "united kingdom", "united states"].map((p) => place(p, "country", p)),
    services: ["Data entry outsourcing"],
    industry: "Business process outsourcing company",
  },
  local: {
    brief: brief({
      reach: ["local"],
      buyer: ["b2c"],
      core_topics: ["no medical exam life insurance", "final expense insurance", "life insurance for seniors", "term life insurance"],
    }),
    places: [place("az", "region", "arizona", "Arizona")],
    services: ["Term life insurance"],
    industry: "Life Insurance Agency",
  },
}
const plan = (c, over = {}) => buildSearchPlan({ footprints, ...clients[c], ...over })
const linksOf = new Map(footprints.map((f) => [f.id, f.links]))
const split = (p) => ({
  onetime: p.queries.filter((q) => linksOf.get(q.footprint_id) === "onetime").length,
  weekly: p.queries.filter((q) => linksOf.get(q.footprint_id) === "weekly").length,
})
if (process.env.SHOW) for (const c of Object.keys(clients)) console.log(c, plan(c).queries.map((q) => `${q.group}: ${q.query} [${q.target_id}]`), plan(c).dropped, plan(c).uncovered)

test("both tabs share the 60 searches: at most 36 and 24", () => {
  for (const c of Object.keys(clients)) {
    const n = split(plan(c))
    assert.ok(n.onetime <= 36 && n.weekly <= 24, `${c} ${JSON.stringify(n)}`)
    assert.ok(n.onetime >= 12 && n.weekly >= 12, `${c} ${JSON.stringify(n)}`)
  }
  assert.deepEqual(split(plan("mixed")), { onetime: 36, weekly: 24 })
})

test("one tab alone gets only its own searches, up to 60", () => {
  for (const c of Object.keys(clients)) {
    const one = split(plan(c, { looksFor: "onetime" }))
    const week = split(plan(c, { looksFor: "weekly" }))
    assert.ok(one.weekly === 0 && one.onetime <= 60 && one.onetime > 0)
    assert.ok(week.onetime === 0 && week.weekly <= 60 && week.weekly > 0)
  }
})

test("every search names one of the client's topics, services, industry or places", () => {
  for (const c of Object.keys(clients)) {
    const { brief: b, places, industry } = clients[c]
    const words = [...b.core_topics, ...b.adjacent_topics, ...places.map((p) => p.searchName), "metro manila", "arizona", industry.toLowerCase().replace(/ (company|agency)$/, ""), "sdr & bdr", "google ads", "virtual assistants"]
    for (const q of plan(c).queries) {
      assert.ok(words.some((w) => q.query.includes(w)), `${c}: ${q.query}`)
      assert.doesNotMatch(q.query, /[:{}"]/)
    }
  }
})

test("weekly searches cover every core topic with different kinds of places", () => {
  for (const c of Object.keys(clients)) {
    const weekly = plan(c).queries.filter((q) => q.group === "weekly")
    for (const t of clients[c].brief.core_topics) assert.ok(weekly.filter((q) => q.query.includes(t)).length >= 2, `${c}: ${t}`)
    assert.ok(new Set(weekly.map((q) => q.footprint_id)).size >= 8, c)
  }
})

test("no place is left without a search, and nothing is searched twice", () => {
  for (const c of Object.keys(clients)) {
    const p = plan(c)
    assert.deepEqual(p.uncovered, [])
    for (const x of clients[c].places) assert.ok(p.perPlace[x.id] > 0, `${c}: ${x.id}`)
    assert.equal(new Set(p.queries.map((q) => `${q.target_id}|${q.query}`)).size, p.queries.length)
  }
})

test("many places never push the client's topics out", () => {
  const places = Array.from({ length: 20 }, (_, i) => place(`c${i}`, "city", `city${i} az`, "Arizona"))
  const p = plan("local", { places })
  assert.ok(p.queries.filter((q) => q.group === "topic").length >= 12)
  assert.ok(p.queries.length <= 60)
  assert.ok(p.dropped > 0)
})
