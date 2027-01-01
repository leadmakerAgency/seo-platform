import assert from "node:assert/strict"
import { test } from "node:test"

import { readXlsx, writeXlsx } from "@/features/backlinks/links/xlsx"
import { emailBody } from "@/features/reports/email"
import { backlinkFigures } from "@/features/reports/figures"
import { byType, changes, countLinks, linkKind, reportable, toRows, weekDates, weeklyFileName, weeklySheets } from "@/features/reports/weekly/data"

const raw = [
  { id: "1", sheet: "listing", site: "Yelp", url: "https://yelp.com/a", live_on: "2026-12-29", link: "nofollow" },
  { id: "2", sheet: "blog_sharing", site: "a.org", url: "https://a.org/p", live_on: "2026-12-28", link: "followed", title: "T" },
  { id: "3", sheet: "blog_sharing", site: "", url: "http://b.org/p", live_on: "2026-12-30", link: "text_only" },
]

test("frozen rows: only real links of known types", () => {
  const rows = toRows([...raw, { id: "4", sheet: "listing", url: "javascript:alert(1)" }, { id: "5", sheet: "nope", url: "https://x.org" }, null, 7])
  assert.deepEqual(rows.map((r) => r.id), ["1", "2", "3"])
  assert.equal(rows[2].site, "Website")
  assert.ok(!("title" in rows[1]))
  for (const bad of [null, {}, "x"]) assert.deepEqual(toRows(bad), [])
})

test("sections follow the sheet's order and hide empty types", () => {
  const s = byType(toRows(raw))
  assert.deepEqual(s.map((x) => [x.label, x.rows.length]), [["Blog Sharing", 2], ["Listings", 1]])
  assert.deepEqual(s[0].rows.map(linkKind), ["Followed link", null])
})

test("the Excel file has the client's three columns, one tab per type", () => {
  const sheets = readXlsx(writeXlsx(weeklySheets(toRows(raw), "acme.com")))
  assert.deepEqual(sheets.map((s) => s.name), ["Blog Sharing", "Listings"])
  const text = JSON.stringify(sheets[0])
  for (const w of ["Blog Sharing Report for acme.com", "S.No", "Website", "Live Link", "https://a.org/p"]) assert.ok(text.includes(w), w)
  assert.ok(!text.includes("Followed"))
})

test("names and dates", () => {
  assert.equal(weekDates("2026-12-28"), "Dec 28 – Jan 3, 2027")
  assert.equal(weeklyFileName("Acmé & Co.", "2026-12-28"), "acme-co-weekly-work-report-2026-12-28")
  assert.equal(weeklyFileName("你好", "2026-12-28"), "client-weekly-work-report-2026-12-28")
  assert.deepEqual([countLinks(1), countLinks(4)], ["1 link", "4 links"])
})

test("what changed since the report was made", () => {
  const link = (id, x = {}) => ({ id, url: "https://a.org", counted: true, gone: false, ...x })
  const now = [link("1"), link("9"), link("2", { gone: true, counted: false }), link("v", { counted: false }), link("3", { counted: false })]
  assert.deepEqual(reportable(now).map((l) => l.id), ["1", "9"])
  assert.deepEqual(changes(toRows(raw), now), { added: 1, removed: 2 })
})

test("the email escapes what people typed", () => {
  const { html, text } = emailBody({ eyebrow: "Weekly Work Report", title: 'A & "B"', intro: "<b>Hi</b>\nthere", link: "https://x.org/a?b=1&c=2", files: "Files.", manager: null })
  assert.ok(html.includes("&lt;b&gt;Hi&lt;/b&gt;<br>there") && html.includes("A &amp; &quot;B&quot;") && html.includes("b=1&amp;c=2"))
  assert.ok(text.includes("Read it online: https://x.org/a?b=1&c=2") && text.endsWith("The LeadMaker team"))
})

test("the Monthly report's figure names both kinds, and old reports stay as they were", () => {
  const s = { live: 15, target: 20, submitted: 1, totalLive: 40, rows: [] }
  assert.equal(backlinkFigures({ backlinks: s })[0].note, "Target 20")
  assert.equal(backlinkFigures({ backlinks: { ...s, weekly: { live: 12, oneTime: 3 } } })[0].note, "Target 20 · 12 weekly, 3 one-time")
  assert.equal(backlinkFigures({ backlinks: { ...s, target: null } })[0].note, null)
})
