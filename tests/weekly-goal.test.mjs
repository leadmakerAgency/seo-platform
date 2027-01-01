import assert from "node:assert/strict"
import { test } from "node:test"

import { ofGoal, splitGoals, weeklyGoalHint, weekPages } from "@/features/backlinks/links/goal"
import { dashboardHref, hasFilters, parseDashboardParams } from "@/features/dashboard/search-params"
import { editClientSchema } from "@/features/overview/schemas"

test("the hint compares a week's links with the monthly target", () => {
  assert.equal(weeklyGoalHint(5, 25), "5 a week is about 20 to 25 a month, inside your target of 25.")
  assert.match(weeklyGoalHint(5, 20), /fill your whole target of 20/)
  assert.match(weeklyGoalHint(10, 20), /more than your target of 20/)
  assert.match(weeklyGoalHint(5, 0), /Set the monthly Backlinks target too/)
  assert.match(weeklyGoalHint(0, 20), /no weekly goal/)
  for (const bad of [Number.NaN, -1, 2.5, 51]) assert.equal(weeklyGoalHint(bad, 20), "")
})

test("without a goal only the count is shown", () => {
  assert.equal(ofGoal(3, 5), "3 of 5")
  assert.equal(ofGoal(7, 5), "7 of 5")
  assert.equal(ofGoal(3, 0), "3")
})

test("Weekly links shows this week and earlier ones, never a later one", () => {
  const today = "2027-01-01"
  assert.deepEqual(weekPages(undefined, today), { week: "2026-12-28", prev: "2026-12-21", next: null, current: true })
  assert.deepEqual(weekPages("2026-12-16", today), { week: "2026-12-14", prev: "2026-12-07", next: "2026-12-21", current: false })
  assert.equal(weekPages("2027-03-01", today).week, "2026-12-28")
  assert.equal(weekPages("nonsense", today).current, true)
})

const row = (o) => ({ name: "A", target: 5, done: 0, planned: 0, behind: false, gone: 0, toCheck: 0, ...o })

test("clients that are behind come first, and the ones without weekly work are only named", () => {
  const r = splitGoals([
    row({ name: "Done", done: 7 }),
    row({ name: "Zed behind", behind: true, done: 1 }),
    row({ name: "No goal, posts", target: 0, done: 2 }),
    row({ name: "Nothing", target: 0 }),
    row({ name: "Gone page", target: 0, toCheck: 1 }),
  ])
  assert.deepEqual(r.shown.map((x) => x.name), ["Zed behind", "Done", "Gone page", "No goal, posts"])
  assert.deepEqual(r.without.map((x) => x.name), ["Nothing"])
  // 7 of 5 at one client doesn't hide that another one is at 1 of 5.
  assert.deepEqual([r.done, r.target, r.behind], [6, 10, 1])
})

test("the Dashboard filter lives in the address and clears with the others", () => {
  const p = parseDashboardParams({ weekly: "behind" })
  assert.equal(p.weekly, "behind")
  assert.equal(hasFilters(p), true)
  assert.equal(dashboardHref(p, {}), "/dashboard?weekly=behind")
  assert.equal(dashboardHref(p, { weekly: undefined }), "/dashboard")
  assert.equal(parseDashboardParams({ weekly: "x" }).weekly, undefined)
})

test("Edit details takes 0 to 50 links a week", () => {
  const f = editClientSchema.shape.weeklyLinks
  assert.equal(f.safeParse(0).success && f.safeParse(50).success, true)
  assert.equal(f.safeParse(51).success || f.safeParse(2.5).success || f.safeParse(-1).success, false)
})
