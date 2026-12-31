// Shockwave AI Search for both tabs (plan 13, Phase 4): the plan of searches, what counts as
// "really found", the 8 tests for a weekly place, and the order of One-time finds.
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"

const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/ai/claude")
      return js("export class ClaudeError extends Error {}\nexport const claudeJsonWithUsage = () => { throw new Error('no calls') }\nexport const claudeResearch = claudeJsonWithUsage")
    if (specifier === "./fetcher" && context.parentURL?.endsWith("/weekly.ts"))
      return js("export const fetchMany = async (items, urlOf) => new Map(items.map((i) => [i, globalThis.pages[urlOf(i)]]))")
    return next(specifier, context)
  },
})
const { planAiSearch, searchLimit, WEEKLY_GROUPS, WEEKLY_SEARCHES } = await import("@/features/backlinks/ai-search/config")
const { parseHtml } = await import("@/features/backlinks/ai-search/fetcher")
const { aiFit, byPick, inTopList } = await import("@/features/backlinks/ai-search/score")
const { namesPlace, reallyFound } = await import("@/features/backlinks/ai-search/weekly")
const { decidePosting, recentPostOf, rulesLinkOf } = await import("@/features/backlinks/links/posting")

const market = (id, countryIso, kind = "country") => ({ id, kind, countryIso })
const brief = { reach: ["national"], site_types: ["directories", "communities", "niche_blogs"], core_topics: ["t1", "t2", "t3"], adjacent_topics: ["a1"] }
const plan = (looksFor, markets = [market("us", "US")], setting = 80, over = {}) =>
  planAiSearch({ markets, brief: { ...brief, ...over }, looksFor, maxSearches: searchLimit(setting, looksFor), searchPrice: 0.01 })

test("one-time plans stay as they were, and never hold a weekly search", () => {
  const p = plan("onetime")
  assert.equal(searchLimit(80, "onetime"), 80)
  assert.equal(p.weeklySearches, 0)
  assert.ok(p.tasks.some((t) => t.category === "communities"))
  assert.ok(p.tasks.every((t) => t.kind !== "weekly"))
})

test("both keeps 20 searches for Weekly on top of the usual limit", () => {
  for (const markets of [[market("us", "US")], [market("us", "US"), market("ph", "PH"), market("za", "ZA")]]) {
    const p = plan("both", markets, 30)
    assert.ok(p.weeklySearches > 0 && p.weeklySearches <= WEEKLY_SEARCHES)
    assert.ok(p.searches - p.weeklySearches <= 30)
    assert.ok(p.estimateUsd > plan("onetime", markets, 30).estimateUsd)
    // Weekly looks for communities itself, so they aren't searched twice.
    assert.ok(!p.tasks.some((t) => t.category === "communities"))
  }
})

test("a weekly run makes only weekly searches, for every kind of place and every topic", () => {
  const p = plan("weekly")
  assert.deepEqual([...new Set(p.tasks.map((t) => t.kind))], ["dossier", "weekly"])
  const weekly = p.tasks.filter((t) => t.kind === "weekly").map((t) => t.weekly)
  for (const g of WEEKLY_GROUPS) {
    const topics = new Set(weekly.filter((w) => w.group === g.key).flatMap((w) => w.topics))
    assert.deepEqual([...topics].sort(), ["a1", "t1", "t2", "t3"], g.key)
  }
  assert.equal(new Set(p.tasks.map((t) => t.key)).size, p.tasks.length)
  assert.ok(p.searches <= 48)
})

test("cities of one country make one weekly area", () => {
  const p = plan("both", [market("a", "US", "city"), market("b", "US", "city")])
  for (const t of p.tasks.filter((t) => t.kind === "weekly")) assert.deepEqual(t.weekly.marketIds, ["a", "b"])
})

test("a tiny limit gives no weekly search instead of going over it", () => {
  assert.equal(planAiSearch({ markets: [market("us", "US")], brief, looksFor: "weekly", maxSearches: 3, searchPrice: 0.01 }).searches, 0)
})

const page = (url, body, words = "tips for cold calls ") =>
  parseHtml(`<html><head><title>P</title></head><body><p>${words.repeat(60)}</p>${body}</body></html>`, new URL(url), 200)

test("only places that were really in the results, or named on a result we opened", async () => {
  const list = "https://list.example/best"
  globalThis.pages = { [list]: page(list, '<a href="https://www.reddit.com/r/linked/">x</a> also r/named, and <a href="https://forum2.example/a">f</a>') }
  const it = (url, found_on = null) => ({ url, name: "n", why: "", quote: "", query: "", found_on })
  const sources = [{ url: list }, { url: "https://forum.example/t/1" }, { url: "https://www.reddit.com/r/direct/comments/1/x" }]
  const got = await reallyFound(
    [
      it("https://forum.example/"),
      it("https://www.reddit.com/r/direct"),
      it("https://www.reddit.com/r/linked", list),
      it("https://www.reddit.com/r/named/", list),
      it("https://forum2.example/", list),
      // Made up, not on the page, a page we never got, a whole platform.
      it("https://www.reddit.com/r/invented"),
      it("https://www.reddit.com/r/name", list),
      it("https://www.reddit.com/r/linked2", "https://unknown.example/"),
      it("https://www.reddit.com/", list),
      it("https://nowhere.example/", list),
    ],
    sources,
  )
  assert.deepEqual(got.map((x) => x.url), [
    "https://forum.example/", "https://www.reddit.com/r/direct", "https://www.reddit.com/r/linked", "https://www.reddit.com/r/named/", "https://forum2.example/",
  ])
  assert.equal(got[0].found_on, null)
  assert.equal(got[2].found_on, list)
  assert.ok(!namesPlace(undefined, "https://www.reddit.com/r/linked"))
})

const fine = { low: false, fit: 5, matches: "Core topic: cold calls" }
const answer = (over) => ({
  rules: "limited", rules_quote: "Members may share one article a week", rules_note: "One a week", alive: "yes", last_post: "3 days ago",
  post_verdict: "post_here", country_fit: 5, ...over,
})
const forum = page("https://forum.example/", '<a href="/rules">Community rules</a><a href="/t/how-to-open-a-call">How to open a call well</a><a href="https://x.example">x</a>')
const rules = page("https://forum.example/rules", "Members may share one article a week in the promotion board.")
const pages = { page: forum, rules, post: null }
const okOf = (r, name) => r.evidence.find((e) => e.test === name)?.ok

test("post here needs an opened page and a rule that is really written there", () => {
  const good = decidePosting(answer(), fine, pages)
  assert.equal(good.verdict, "post_here")
  assert.equal(good.rulesUrl, "https://forum.example/rules")
  // The quote isn't on any page: we don't know the rules.
  const made = decidePosting(answer({ rules_quote: "Companies are welcome to advertise here" }), fine, pages)
  assert.deepEqual([made.verdict, made.rulesNote, made.rulesUrl, okOf(made, "rules")], ["ok", null, null, null])
  // Reddit and others don't open for us: never better than OK.
  const closed = decidePosting(answer(), fine, { page: null, rules: null, post: null }, "https://www.list.example/best")
  assert.deepEqual([closed.verdict, closed.opened], ["ok", false])
  assert.equal(closed.evidence.find((e) => e.test === "found").note, "Named on list.example")
})

test("off topic, against the rules or closed to the public is Avoid; a dead place isn't Post here", () => {
  assert.equal(decidePosting(answer(), { low: true, fit: 2, matches: null }, pages).verdict, "avoid")
  assert.equal(decidePosting(answer({ rules: "not_allowed" }), fine, pages).verdict, "avoid")
  // "Not allowed" without the words for it is only a doubt.
  assert.equal(decidePosting(answer({ rules: "not_allowed", rules_quote: "made up words here" }), fine, pages).verdict, "ok")
  assert.equal(decidePosting(answer({ post_verdict: "avoid" }), fine, pages).verdict, "avoid")
  assert.equal(decidePosting(answer({ alive: "no" }), fine, pages).verdict, "ok")
})

test("the rules page and one recent post are found among the links", () => {
  assert.equal(rulesLinkOf(forum), "https://forum.example/rules")
  assert.equal(recentPostOf(forum), "https://forum.example/t/how-to-open-a-call")
  const none = page("https://forum.example/", '<a href="/login">Log in to the community now</a>')
  assert.deepEqual([rulesLinkOf(none), recentPostOf(none)], [null, null])
})

const score = (over) =>
  aiFit({
    relevance: 5, real: 3, reachable: 3, worthIt: 3, foundBy: ["research"], authority: 3, flags: [], pageOk: true, paidOnly: false,
    shared: 0, followed: false, linksGone: false, hardToCopy: false, ...over,
  })

test("a strong but unrelated site can't score its way up", () => {
  const strong = { real: 5, reachable: 5, worthIt: 5, foundBy: ["ranking", "a"], authority: 5, shared: 5, followed: true }
  assert.ok(score({ ...strong, relevance: 2 }) <= 30)
  assert.ok(score({ relevance: 5 }) > score({ ...strong, relevance: 2 }))
  assert.ok(score({ flags: ["sells_posts"] }) < score({}))
  assert.ok(score({ ...strong }) <= 100)
})

test("the top list: relevance first, no thin lists, nothing unjudged", () => {
  const p = (over) => ({ verdict: "keep", relevance: 4, fit: 50, thinList: false, links: "onetime", ...over })
  assert.ok(inTopList(p()))
  assert.ok(inTopList(p({ links: null })))
  for (const over of [{ relevance: 2 }, { relevance: null }, { verdict: null }, { verdict: "spam" }, { thinList: true }, { links: "weekly" }])
    assert.ok(!inTopList(p(over)), JSON.stringify(over))
  const list = [{ relevance: 4, rank: 1 }, { relevance: 5, rank: 9 }, { relevance: 5, rank: 2 }]
  assert.deepEqual([...list].sort(byPick).map((x) => x.rank), [2, 9, 1])
})
