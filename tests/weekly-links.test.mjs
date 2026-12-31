import assert from "node:assert/strict"
import { test } from "node:test"

import { listsOf, weeklyListOf } from "@/features/backlinks/links/constants"
import { spaceOf, spaceProblem } from "@/features/backlinks/links/space"

const key = (u) => spaceOf(u)?.key ?? null

test("a topic place is read from the ways people paste it", () => {
  for (const u of [
    "https://www.reddit.com/r/SkincareAddiction",
    "https://old.reddit.com/r/skincareaddiction/comments/abc/title/",
    "http://reddit.com/r/SkincareAddiction/?utm_source=x",
  ])
    assert.equal(key(u), "reddit.com/r/skincareaddiction")
  assert.equal(spaceOf("https://www.reddit.com/r/SkincareAddiction").name, "r/SkincareAddiction")
  assert.equal(key("https://skincarehelp.quora.com/some-post"), "skincarehelp.quora.com")
  assert.equal(key("https://www.quora.com/topic/Skin-Care"), "quora.com/topic/skin-care")
  assert.equal(key("https://in.pinterest.com/anna/dark-spots/"), "pinterest.com/anna/dark-spots")
  assert.equal(key("https://medium.com/better-skin/a-post-123"), "medium.com/better-skin")
  assert.equal(key("https://www.linkedin.com/groups/12345/"), "linkedin.com/groups/12345")
  assert.equal(key("https://www.facebook.com/groups/skincareph"), "facebook.com/groups/skincareph")
})

test("other pages are not topic places", () => {
  for (const u of [
    "https://www.reddit.com/",
    "https://www.reddit.com/user/anna",
    "https://es.quora.com/",
    "https://www.quora.com/Which-soap-is-best",
    "https://www.pinterest.com/pin/12345/",
    "https://www.pinterest.com/anna/",
    "https://medium.com/@anna/a-post",
    "https://medium.com/tag/skincare",
    "https://example.com/r/thing",
    "not a link",
  ])
    assert.equal(key(u), null, u)
})

test("a whole general site is refused, a normal site is fine", () => {
  assert.match(spaceProblem("https://reddit.com"), /subreddit/)
  assert.match(spaceProblem("https://www.quora.com"), /Quora Space/)
  assert.match(spaceProblem("https://pinterest.com/anna/"), /board/)
  assert.equal(spaceProblem("https://www.reddit.com/r/skincare"), null)
  assert.equal(spaceProblem("https://skincareforum.com/new"), null)
})

const site = (o) => ({ status: "more", foundIn: ["standard"], rankStandard: null, rankAi: null, ...o })

test("each search shows its own finds; Manual shows every approved site", () => {
  assert.equal(weeklyListOf(site({ status: "suggested", rankStandard: 3 }), "standard"), "review")
  assert.equal(weeklyListOf(site({ status: "suggested", rankStandard: 3 }), "ai"), null)
  assert.equal(weeklyListOf(site({ status: "suggested", rankStandard: 3 }), "manual"), null)
  // Found by both, in the top list of one only.
  const both = site({ status: "suggested", foundIn: ["standard", "ai"], rankAi: 1 })
  assert.equal(weeklyListOf(both, "ai"), "review")
  assert.equal(weeklyListOf(both, "standard"), "more")
  for (const foundIn of [["standard"], ["ai"], ["manual"]])
    assert.equal(weeklyListOf(site({ status: "active", foundIn }), "manual"), "approved")
  assert.equal(weeklyListOf(site({ status: "paused" }), "standard"), "approved")
  assert.equal(weeklyListOf(site({ status: "paused" }), "manual"), "paused")
})

test("no site can end up in a list the tab doesn't offer", () => {
  for (const status of ["suggested", "more", "active", "paused", "rejected", "hidden"])
    for (const foundIn of [["standard"], ["ai"], ["manual"], ["standard", "manual"], ["ai", "standard"]]) {
      const shown = ["standard", "ai", "manual"].filter((mode) => {
        const list = weeklyListOf(site({ status, foundIn }), mode)
        if (list) assert.ok(listsOf(mode).includes(list), `${mode} ${status}`)
        return list
      })
      assert.ok(shown.length > 0, `${status} ${foundIn} shows nowhere`)
    }
})
