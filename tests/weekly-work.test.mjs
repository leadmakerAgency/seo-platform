import assert from "node:assert/strict"
import { test } from "node:test"

import {
  lastPosted,
  nextPossible,
  timingWarnings,
  weekFrom,
  weekLabel,
  weekMix,
  weekStart,
} from "@/features/backlinks/links/week"
import { forTab, matchCatalog, matchContext, weeklyMarks, weeklyOrder } from "@/features/backlinks/manual/match"
import { cleanPitch, mailLink } from "@/features/backlinks/manual/pitch-text"

const post = (o) => ({ id: "p", siteId: "s", status: "live", weekStart: "2026-12-28", liveOn: null, ...o })
const site = { id: "s", minGapDays: 7, maxPerWeek: 1 }

test("weeks start on Monday, also across the year end", () => {
  assert.equal(weekStart("2026-12-28"), "2026-12-28")
  assert.equal(weekStart("2027-01-03"), "2026-12-28")
  assert.equal(weekStart("2027-01-04"), "2027-01-04")
  assert.equal(weekLabel("2026-12-28"), "Dec 28 – Jan 3")
  assert.equal(weekFrom("2026-12-30", "2027-02-01"), "2026-12-28")
  for (const bad of [undefined, "", "soon", "2026-13-45"])
    assert.equal(weekFrom(bad, "2026-12-31"), "2026-12-28")
})

test("a site can be used again once its gap has passed", () => {
  const posts = [
    post({ id: "1", liveOn: "2026-12-22", weekStart: "2026-12-21" }),
    post({ id: "2", liveOn: "2026-12-10", weekStart: "2026-12-07" }),
    post({ id: "3", siteId: null, liveOn: "2026-12-30" }),
  ]
  assert.deepEqual([...lastPosted(posts)], [["s", "2026-12-22"]])
  assert.equal(nextPossible("2026-12-22", 7), "2026-12-29")
  assert.equal(nextPossible(undefined, 7), null)
  assert.deepEqual(timingWarnings(site, "2026-12-28", posts, null), [])
  assert.match(timingWarnings({ ...site, minGapDays: 30 }, "2026-12-28", posts, null)[0], /Too soon.*Jan 21/)
})

test("a second post in the week warns, but not against the line itself or a skipped one", () => {
  const posts = [post({ id: "1", status: "planned" }), post({ id: "2", status: "skipped" })]
  assert.match(timingWarnings(site, "2026-12-28", posts, null)[0], /Already 1 post there/)
  assert.deepEqual(timingWarnings(site, "2026-12-28", posts, "1"), [])
})

test("the mix warns below 60% on-topic and leaves skipped lines out", () => {
  const line = (onTopic, status = "planned") => ({ status, counted: status === "live", onTopic })
  assert.deepEqual(weekMix([line(true, "live"), line(true), line(true), line(false), line(false)]), {
    done: 1,
    lines: 5,
    onTopic: 3,
    low: false,
  })
  assert.equal(weekMix([line(true), line(false)]).low, true)
  assert.equal(weekMix([line(true), line(false, "skipped")]).low, false)
  assert.equal(weekMix([]).low, false)
})

const cat = (o) => ({
  id: o.name,
  kind: "site",
  category: "publishing",
  host: "x.ph",
  countries: [],
  reach: [],
  buyer: [],
  offering: [],
  industries: [],
  pricing: "free",
  typicalLink: "unknown",
  priority: 2,
  benefits: [],
  needs: [],
  warnings: null,
  verifiedAt: null,
  cadence: "one_time",
  postTypes: [],
  sort: 1,
  ...o,
})
const brief = {
  reach: [],
  buyer: [],
  offering: [],
  core_topics: ["Skincare soap"],
  adjacent_topics: ["Wellness"],
  exclude_terms: ["casino"],
  site_types: ["niche_blogs"],
}
const ctx = matchContext({ brief, countries: ["ph"], industry: null, profile: null })
const match = (o) => matchCatalog([cat(o)], ctx, (c) => c)[0]

test("each tab offers its own catalog sites, and a play is never weekly", () => {
  const all = [
    cat({ name: "once" }),
    cat({ name: "week", cadence: "weekly" }),
    cat({ name: "both", cadence: "both" }),
    cat({ name: "play", kind: "play", cadence: "both" }),
  ]
  assert.deepEqual(forTab(all, "onetime").map((s) => s.name), ["once", "both", "play"])
  assert.deepEqual(forTab(all, "weekly").map((s) => s.name), ["week", "both"])
})

test("the setup's words to leave out and kinds of site decide what fits", () => {
  assert.equal(match({ name: "Beauty blog" }).fits, true)
  assert.match(match({ name: "Casino blog" }).misfit, /casino/)
  assert.match(match({ name: "Forum", category: "community" }).misfit, /left out in the setup/)
  assert.equal(match({ name: "US blog", countries: ["US"] }).fits, false)
})

test("a catalog site's relevance comes from the client's topics", () => {
  const marks = (o) => weeklyMarks(match(o), ctx)
  assert.deepEqual(marks({ name: "Skin", industries: ["skincare"], countries: ["PH"], verifiedAt: "2026-12-31" }), {
    topicFit: 4,
    countryFit: 5,
    verdict: "post_here",
    matches: "Core topic: skincare soap",
  })
  assert.equal(marks({ name: "Well", industries: ["wellness"] }).matches, "Related topic: wellness")
  assert.equal(marks({ name: "Anything" }).topicFit, 3)
  assert.equal(marks({ name: "Cars", industries: ["cars"] }).verdict, "avoid")
})

test("the weekly catalog lists related sites before general ones, and misfits last", () => {
  const all = [
    cat({ name: "Big general", priority: 3, authority: 90, benefits: ["ranking"] }),
    cat({ name: "General", priority: 1 }),
    cat({ name: "Related, small", priority: 1, industries: ["wellness"] }),
    cat({ name: "Related, better", priority: 2, industries: ["skincare"] }),
    cat({ name: "Cars", priority: 3, industries: ["cars"] }),
  ]
  assert.deepEqual(
    weeklyOrder(matchCatalog(all, ctx, (c) => c), ctx).map((m) => m.site.name),
    ["Related, better", "Related, small", "Big general", "General", "Cars"],
  )
})

test("an email draft has no placeholders and opens safely in a mail program", () => {
  const p = cleanPitch({ subject: "Subject: Your\nsoap list", body: "Hi [Name],\r\n\r\n\r\n\r\nThanks." })
  assert.deepEqual(p, { subject: "Your soap list", body: "Hi,\n\nThanks." })
  assert.equal(
    mailLink("a@b.ph", { subject: "Q&A", body: "x\ny" }),
    "mailto:a@b.ph?subject=Q%26A&body=x%0Ay",
  )
})
