import assert from "node:assert/strict"
import { test } from "node:test"

import { percentOf, qualityOf, reached } from "@/features/backlinks/links/quality"

const TODAY = "2027-01-29"
const link = (x = {}) => ({
  source: "post", id: "1", sheet: "blog_sharing", siteName: "a.org", title: null, url: "https://a.org/1", liveOn: "2027-01-01",
  targetUrl: null, madeBy: "team", counted: true, onTopic: true, ownSite: true, who: null, minutes: null, gone: false,
  pageState: "open", linkState: "followed", indexable: true, checkedAt: "2027-01-02", checkNote: null, confirmedAt: null, checkFails: 0, ...x,
})
const scores = (list, by = "team") => {
  const { scores: s } = qualityOf(list, by, TODAY)
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, `${v.good}/${v.of}+${v.unknown}`]))
}

test("a good link scores on everything, and the two sides stay apart", () => {
  const list = [link(), link({ madeBy: "vendor", onTopic: null, linkState: "text_only" })]
  assert.deepEqual(scores(list), { stays: "1/1+0", clickable: "1/1+0", google: "1/1+0", topic: "1/1+0" })
  assert.deepEqual(scores(list, "vendor"), { stays: "1/1+0", clickable: "0/1+0", google: "1/1+0", topic: "0/0+1" })
})

test("one-time listings are left out", () => {
  assert.equal(qualityOf([link({ source: "listing" })], "team", TODAY).links, 0)
})

test("staying online counts from day 28 and says when that is", () => {
  assert.deepEqual(scores([link({ liveOn: "2027-01-02" })]).stays, "0/0+0")
  assert.equal(qualityOf([link({ liveOn: "2027-01-05" }), link({ liveOn: "2027-01-02" })], "team", TODAY).staysFrom, "2027-01-30")
  assert.equal(qualityOf([link()], "team", TODAY).staysFrom, null)
  assert.equal(qualityOf([], "team", TODAY).staysFrom, null)
})

test("gone needs a person or two missing looks; a blocked page is not known", () => {
  assert.equal(scores([link({ gone: true })]).stays, "0/1+0")
  assert.equal(scores([link({ pageState: "gone", linkState: null, checkFails: 1 })]).stays, "0/0+1")
  assert.equal(scores([link({ pageState: "gone", linkState: null, checkFails: 2 })]).stays, "0/1+0")
  const blocked = scores([link({ pageState: "blocked", linkState: null, indexable: null })])
  assert.deepEqual([blocked.stays, blocked.clickable, blocked.google], ["0/0+1", "0/0+1", "0/0+1"])
  const seen = scores([link({ pageState: "blocked", linkState: null, indexable: null, confirmedAt: "2027-01-03" })])
  assert.deepEqual([seen.stays, seen.clickable, seen.google], ["1/1+0", "1/1+0", "0/0+1"])
  assert.equal(scores([link({ pageState: null, linkState: null, indexable: null, checkedAt: null })]).clickable, "0/0+1")
})

test("links that are gone only count for staying online", () => {
  const s = scores([link(), link({ gone: true, linkState: "not_found", onTopic: false })])
  assert.deepEqual(s, { stays: "1/2+0", clickable: "1/1+0", google: "1/1+0", topic: "1/1+0" })
})

test("nofollow and user links are clickable, hidden pages are not fine with Google", () => {
  const s = scores([link({ linkState: "nofollow", indexable: false }), link({ linkState: "ugc" }), link({ linkState: "not_found" })])
  assert.deepEqual([s.clickable, s.google], ["2/3+0", "2/3+0"])
})

test("goals: exactly on it is reached, and a percent never rounds up to it", () => {
  assert.equal(reached("topic", { good: 3, of: 5, unknown: 0 }), true)
  assert.equal(percentOf({ good: 3, of: 5, unknown: 0 }), 60)
  assert.equal(reached("stays", { good: 949, of: 1000, unknown: 0 }), false)
  assert.equal(percentOf({ good: 949, of: 1000, unknown: 0 }), 94)
  assert.equal(percentOf({ good: 29, of: 100, unknown: 0 }), 29)
  assert.equal(reached("google", { good: 0, of: 0, unknown: 4 }), null)
  assert.equal(percentOf({ good: 0, of: 0, unknown: 4 }), null)
})

test("the average time uses only links that have one", () => {
  const q = qualityOf([link({ minutes: 20 }), link({ minutes: 31 }), link()], "team", TODAY)
  assert.deepEqual([q.minutes, q.timed, q.links], [26, 2, 3])
  assert.equal(qualityOf([link()], "team", TODAY).minutes, null)
})
