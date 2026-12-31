import assert from "node:assert/strict"
import { test } from "node:test"

import { parseHtml } from "@/features/backlinks/ai-search/fetcher"
import { classify } from "@/features/backlinks/classify"
import { readPage } from "@/features/backlinks/links/page-check"
import { byRelevance, judge, setupItems, siteName, suggestable } from "@/features/backlinks/relevance"

const items = setupItems(
  { core_topics: ["lead generation", "telemarketing"], adjacent_topics: ["CRM", "telemarketing"], audience: "Owners of small companies" },
  ["Virtual Assistants"],
  [{ label: "Metro Manila, PH" }],
)
const said = (over) => ({ fit: 5, match: "T1", country_fit: 5, ...over })

test("the setup becomes a short list with keys, each thing once", () => {
  assert.deepEqual(items.map((i) => `${i.key}:${i.label}`), [
    "T1:lead generation", "T2:telemarketing", "T3:virtual assistants", "A1:crm", "P1:Metro Manila, PH", "B:the client's buyers",
  ])
})

test("a site that matches nothing in the setup is Low, however good Claude says it is", () => {
  for (const match of [null, "", "T9", "lead generation"]) assert.ok(judge(said({ match }), items).low, String(match))
})

test("a site for another country is Low", () => {
  assert.ok(judge(said({ country_fit: 1 }), items).low)
  assert.ok(judge(said({ country_fit: 2 }), items).low)
  assert.ok(!judge(said({ country_fit: 3 }), items).low)
})

test("core topics count more than adjacent ones, and those more than a place", () => {
  const fit = (match) => judge(said({ match }), items).fit
  assert.deepEqual([fit("T1"), fit("A1"), fit("P1")], [5, 4, 3])
  assert.equal(judge(said({}), items).matches, "Core topic: lead generation")
})

test("order: relevance, then post here, then easier, then strength", () => {
  const r = (fit, doable, score, verdict = null) => ({ fit, doable, score, spam: null, verdict })
  const strongButWeak = r(3, 3, 0.95)
  const list = [strongButWeak, r(5, 1, 0.1), r(5, 3, 0.1), r(4, 3, 0.9, "ok"), r(4, 1, 0.1, "post_here")]
  assert.deepEqual([...list].sort(byRelevance).map((x) => [x.fit, x.doable]), [[5, 3], [5, 1], [4, 1], [4, 3], [3, 3]])
  assert.ok(!suggestable(r(2, 3, 1)))
  assert.ok(!suggestable(r(5, 3, 1, "avoid")))
  assert.ok(!suggestable({ ...r(5, 3, 1), spam: 60 }))
})

test("the site's real name, not words from a page title", () => {
  assert.equal(siteName("zoominfo.com", "US Accredited Business Directory", "ZoomInfo"), "ZoomInfo")
  assert.equal(siteName("zoominfo.com", "US Accredited Business Directory", "Best Business Lists"), "zoominfo.com")
  assert.equal(siteName("philstar.com", "philstar.com", "The Philippine Star"), "The Philippine Star")
  assert.equal(siteName("pcci.org.ph", "x", "Philippine Chamber of Commerce and Industry"), "Philippine Chamber of Commerce and Industry")
  assert.equal(siteName("yelp.com", "Yelp", null), "Yelp")
  assert.equal(siteName("yelp.com", "Yelp", "<b>Yelp</b>"), "Yelp")
})

const page = (head, body = "", header = "") =>
  parseHtml(`<html><head><title>Forum</title>${head}</head><body><p>${"words about leads ".repeat(60)}</p>${body}</body></html>`, new URL("https://forum.example/"), 200, header)

test("noindex is read from the page and the header, for everyone or Google only", () => {
  assert.equal(page("").noindex, false)
  assert.equal(page('<meta name="robots" content="noindex, follow">').noindex, true)
  assert.equal(page('<meta name="robots" content="none">').noindex, true)
  assert.equal(page('<meta name="googlebot" content="noindex">').noindex, true)
  assert.equal(page("", "", "noindex").noindex, true)
  assert.equal(page("", "", "googlebot: noindex").noindex, true)
  assert.equal(page("", "", "otherbot: noindex").noindex, false)
  assert.equal(page("", "", "max-image-preview: none, index").noindex, false)
  assert.equal(page('<meta name="robots" content="index, max-image-preview:none">').noindex, false)
  assert.equal(page('<meta name="robots" content="nofollow">').pageNofollow, true)
})

test("one look at a weekly page: gone, sign-in only, not listed, or fine", () => {
  const ok = page("", '<a href="https://other.example/">x</a>')
  const r = readPage({ ...ok, finalUrl: "https://forum.example/" })
  assert.deepEqual([r.checked, r.avoid, r.weak], [true, false, false])
  assert.ok(r.evidence.some((e) => e.test === "links" && e.ok))
  assert.ok(readPage({ ...ok, finalUrl: "https://forum.example/login?next=/" }).avoid)
  assert.ok(readPage({ ...ok, status: "gone" }).avoid)
  const hidden = readPage({ ...ok, noindex: true })
  assert.deepEqual([hidden.avoid, hidden.weak], [false, true])
  // The site refused the visit: nothing is known, so nothing is claimed.
  assert.deepEqual(readPage({ ...ok, status: "blocked" }), { checked: false, evidence: [], avoid: false, weak: false })
})

test("a Weekly search keeps articles and company blogs, but not competitors, documents or excluded words", () => {
  const ctx = {
    city: "", state: null, stateCode: null, otherStates: [], clientDomain: "client.example", agencyDomains: new Set(),
    competitorDomains: new Set(["rival.example"]), serviceTerms: ["plumbing"], library: new Map(), blockedRoots: new Set(["blocked.example"]),
    local: true, excludeTerms: ["jobs"],
  }
  const why = (host, links, title = "10 plumbing tips you should know", path = "/blog/10-plumbing-tips") =>
    classify({ url: `https://${host}${path}`, title, desc: "" }, { siteKey: host, domain: host, host, rankTarget: host }, ctx, links).filterReason
  assert.notEqual(why("acmeplumbing.example", "onetime"), null)
  assert.equal(why("acmeplumbing.example", "weekly"), null)
  assert.equal(why("rival.example", "weekly"), "competitor")
  assert.equal(why("client.example", "weekly"), "own_site")
  assert.equal(why("blocked.example", "weekly"), "blocked")
  assert.equal(why("forum.example", "weekly", "Plumbing jobs"), "excluded_term")
  assert.equal(why("forum.example", "weekly", "Guide", "/guide.pdf"), "pdf")
})
