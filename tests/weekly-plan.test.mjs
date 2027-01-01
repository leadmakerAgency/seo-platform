import assert from "node:assert/strict"
import { test } from "node:test"

import { movedDue, nextWeekOf, planWeek, whatToPost } from "@/features/backlinks/links/plan"
import { firstFit, weekMix } from "@/features/backlinks/links/week"

const WEEK = "2027-01-04"
const site = (id, o = {}) => ({
  id,
  name: id,
  status: "active",
  postTypes: ["blog_sharing"],
  topicFit: 5,
  verdict: "ok",
  minGapDays: 7,
  maxPerWeek: 1,
  ...o,
})
const post = (siteId, o = {}) => ({
  id: `${siteId}-${o.weekStart ?? ""}${o.liveOn ?? ""}`,
  siteId,
  type: "blog_sharing",
  status: "live",
  weekStart: "2026-12-28",
  liveOn: "2026-12-28",
  articleId: null,
  targetUrl: null,
  ...o,
})
const page = (n, o = {}) => ({ articleId: `a${n}`, url: `https://acme.com/blog/${n}`, title: `Post ${n}`, imageId: `i${n}`, ...o })
const plan = (o) => planWeek({ sites: [], posts: [], pages: [], website: "https://acme.com", week: WEEK, today: WEEK, want: 5, ...o })
const ids = (p) => p.lines.map((l) => l.siteId)

test("longest since the last post goes first, never posted before that", () => {
  const p = plan({
    sites: [site("a"), site("b"), site("c")],
    posts: [post("a", { liveOn: "2026-12-01", weekStart: "2026-11-30" }), post("b", { liveOn: "2026-11-10", weekStart: "2026-11-09" })],
    want: 2,
  })
  assert.deepEqual(ids(p).sort(), ["b", "c"])
  assert.equal(p.missing, 0)
})

test("too few sites: plans fewer and says how many are missing, never one site twice", () => {
  const p = plan({ sites: [site("a"), site("b"), site("c")] })
  assert.deepEqual([...new Set(ids(p))].length, 3)
  assert.equal(p.missing, 2)
  assert.equal(plan({}).missing, 5)
})

test("gaps and the weekly limit are kept", () => {
  const sites = [site("month", { minGapDays: 30 }), site("used"), site("late"), site("twice", { maxPerWeek: 2 })]
  const posts = [
    post("month", { liveOn: "2026-12-20", weekStart: "2026-12-14" }),
    post("used", { status: "planned", weekStart: WEEK, liveOn: null }),
    post("late", { liveOn: "2026-12-31" }),
  ]
  const p = plan({ sites, posts })
  assert.deepEqual(ids(p).sort(), ["late", "twice", "twice"])
  assert.equal(p.resting, 2)
  // Posted on Thursday with a gap of 7 days: due on Thursday at the earliest.
  assert.ok(p.lines.find((l) => l.siteId === "late").dueOn >= "2027-01-07")
  // A skipped line frees the site again.
  assert.deepEqual(ids(plan({ sites: [site("used")], posts: [post("used", { status: "skipped", weekStart: WEEK, liveOn: null })] })), ["used"])
})

test("a post already planned later keeps its gap too", () => {
  const later = post("a", { status: "planned", liveOn: null, weekStart: "2027-01-11" })
  assert.equal(firstFit(site("a"), WEEK, [later], null).ok, true)
  assert.equal(firstFit(site("a", { minGapDays: 30 }), WEEK, [later], null).ok, false)
})

test("paused, low relevance and avoid are never planned", () => {
  const sites = [site("p", { status: "paused" }), site("low", { topicFit: 2 }), site("bad", { verdict: "avoid" }), site("ok")]
  assert.deepEqual(ids(plan({ sites })), ["ok"])
})

test("at least 60% of the week is on-topic, counting the lines already there", () => {
  const general = ["g1", "g2", "g3", "g4"].map((n) => site(n, { topicFit: 3 }))
  const all = [...general, site("t1"), site("t2"), site("t3")]
  const p = plan({ sites: all })
  assert.equal(p.lines.length, 5)
  assert.equal(p.lines.filter((l) => l.onTopic).length, 3)
  for (let n = 1; n <= 7; n++) {
    const r = plan({ sites: all, want: n })
    assert.equal(weekMix(r.lines.map((l) => ({ status: "planned", counted: false, onTopic: l.onTopic }))).low, false, `${n} lines`)
  }
  assert.equal(plan({ sites: general }).lines.length, 0)
  assert.equal(plan({ sites: general }).general, 4)
  // Two general lines are there already: only on-topic ones may join.
  const there = ["g1", "g2"].map((s) => post(s, { status: "planned", liveOn: null, weekStart: WEEK }))
  assert.deepEqual(ids(plan({ sites: all, posts: there, want: 3 })).sort(), ["t1", "t2", "t3"])
  // "Not checked" doesn't count as on-topic.
  assert.equal(plan({ sites: [site("x", { topicFit: null })] }).lines.length, 0)
})

test("types are mixed, and a video is planned only where nothing else fits", () => {
  const both = ["blog_sharing", "image_sharing"]
  const p = plan({ sites: [site("a", { postTypes: both }), site("b", { postTypes: both }), site("v", { postTypes: ["video_sharing", "qa_submission"] })] })
  assert.deepEqual(p.lines.map((l) => l.type).sort(), ["blog_sharing", "image_sharing", "qa_submission"])
  assert.equal(plan({ sites: [site("v", { postTypes: ["video_sharing"] })] }).lines[0].type, "video_sharing")
  assert.equal(plan({ sites: [site("p", { postTypes: ["profile_creation"] })] }).lines[0].type, "blog_sharing")
})

test("shares what was shared longest ago, each page once a week", () => {
  const posts = [
    post(null, { articleId: "a1", weekStart: "2026-12-28" }),
    post(null, { targetUrl: "https://www.acme.com/blog/2/?utm_source=x", weekStart: "2026-12-07", liveOn: "2026-12-08" }),
  ]
  const p = plan({ sites: [site("a"), site("b"), site("c")], posts, pages: [page(1), page(2), page(3)] })
  assert.deepEqual(p.lines.map((l) => l.articleId), ["a3", "a2", "a1"])
  assert.equal(p.lines[0].targetUrl, "https://acme.com/blog/3")
  assert.match(p.lines[0].title, /Short post about “Post 3”/)
})

test("an image post takes the article's image; no page means the website", () => {
  const one = plan({ sites: [site("a", { postTypes: ["image_sharing"] })], pages: [page(1)] }).lines[0]
  assert.equal(one.mediaId, "i1")
  const none = plan({ sites: [site("a")] }).lines[0]
  assert.deepEqual([none.targetUrl, none.title, none.mediaId], ["https://acme.com", "", null])
})

test("days are spread over the work week, from today on", () => {
  const sites = ["a", "b", "c", "d", "e"].map((n) => site(n))
  assert.deepEqual(plan({ sites }).lines.map((l) => l.dueOn), ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"])
  assert.ok(plan({ sites, today: "2027-01-07" }).lines.every((l) => l.dueOn >= "2027-01-07" && l.dueOn <= "2027-01-08"))
  assert.ok(plan({ sites, today: "2027-01-10" }).lines.every((l) => l.dueOn === "2027-01-10"))
})

test("moving a line keeps its weekday; an old line comes to this week", () => {
  assert.equal(nextWeekOf("2027-01-04", "2027-01-04"), "2027-01-11")
  assert.equal(nextWeekOf("2026-11-30", "2027-01-04"), "2027-01-04")
  assert.equal(movedDue("2026-12-31", "2026-12-28", "2027-01-04"), "2027-01-07")
  assert.equal(movedDue(null, "2026-12-28", "2027-01-04"), null)
})

test("what to post stays inside the field's limit", () => {
  for (const t of ["blog_submission", "qa_submission", "image_sharing", "other"]) assert.ok(whatToPost(t, "x".repeat(900)).length <= 300)
})
