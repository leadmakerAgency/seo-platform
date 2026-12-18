import assert from "node:assert/strict"
import { test } from "node:test"

import { kindOf } from "@/features/keyword-placement/urls"
import { roleIssues } from "@/features/keyword-roles/warnings"
import { likelyGroup } from "@/lib/keyword-role/likely"
import { scoreKeyword, weakReasons } from "@/features/rankings/scoring"
import { keywordGroups } from "@/features/reports/figures"

test("a likely role for suggestions comes from wording, then intent", () => {
  assert.equal(likelyGroup("how much does car insurance cost", "commercial"), "article")
  assert.equal(likelyGroup("car insurance near me", "informational"), "page")
  assert.equal(likelyGroup("car insurance phoenix", "transactional"), "page")
  assert.equal(likelyGroup("car insurance phoenix", "informational"), "article")
  assert.equal(likelyGroup("car insurance phoenix", null), null)
})

test("role warnings", () => {
  const base = { confidence: "high", position: null, rankingType: null, hasTarget: false, serpWantsPage: false }
  assert.deepEqual(roleIssues({ ...base, role: "service" }), ["no_page"])
  assert.deepEqual(roleIssues({ ...base, role: "article" }), ["no_article"])
  assert.deepEqual(roleIssues({ ...base, role: "home" }), [])
  assert.deepEqual(roleIssues({ ...base, role: "article", confidence: "low" }), [])
  assert.deepEqual(roleIssues({ ...base, role: "service", position: 8, rankingType: "article" }), ["wrong_page"])
  assert.deepEqual(roleIssues({ ...base, role: "service", position: 8, rankingType: "article", serpWantsPage: true }), ["promote"])
  assert.deepEqual(roleIssues({ ...base, role: "article", position: 4, rankingType: "service" }), ["wrong_page"])
  assert.deepEqual(roleIssues({ ...base, role: "faq", position: 4, rankingType: "service" }), [])
  assert.deepEqual(roleIssues({ ...base, role: null }), [])
})

test("an on-topic question isn't weak; an off-topic one is", () => {
  const facts = { phrase: "what is sdr", localVolume: 50, nationalVolume: 500, difficulty: 20, cpc: 2, intent: "informational", position: null, coreKeyword: null, checks: 0, checksFound: 0 }
  const untyped = { ...facts, score: scoreKeyword(facts).score }
  assert.ok(weakReasons(untyped, [untyped], null).some((r) => r.includes("information")))
  const article = { ...facts, roleGroup: "article" }
  const a = { ...article, score: scoreKeyword(article).score }
  assert.ok(a.score > untyped.score)
  assert.ok(!weakReasons(a, [a], null).some((r) => r.includes("information")))
  const off = { ...facts, roleGroup: "off_topic", score: 60 }
  assert.ok(weakReasons(off, [off], null).some((r) => r.includes("Not about")))
})

test("article folders count as posts when the site is read", () => {
  assert.equal(kindOf(new URL("https://marketbeacon.com.au/briefings/asx-mining-guide")), "post")
  assert.equal(kindOf(new URL("https://x.com/blog/hello")), "post")
  assert.equal(kindOf(new URL("https://x.com/auto-insurance/")), "page")
  assert.equal(kindOf(new URL("https://x.com/")), "home")
})

test("the report splits keywords once any is an article keyword", () => {
  const row = (keyword, kind) => ({ keyword, googleStart: null, googleEnd: 4, bing: null, maps: null, volume: null, kind })
  assert.deepEqual(keywordGroups([]), [])
  assert.deepEqual(keywordGroups([row("a"), row("b", "page")]).map((g) => g.title), ["Keywords"])
  const split = keywordGroups([row("a", "page"), row("b", "article"), row("c")])
  assert.deepEqual(split.map((g) => [g.title, g.rows.map((r) => r.keyword)]), [
    ["Your service pages", ["a", "c"]],
    ["Your articles", ["b"]],
  ])
  assert.deepEqual(keywordGroups([row("b", "article")]).map((g) => g.title), ["Your articles"])
})
