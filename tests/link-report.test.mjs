import assert from "node:assert/strict"
import { test } from "node:test"

import { strToU8, zipSync } from "fflate"

import {
  findDate,
  guessType,
  hostOf,
  parseCsv,
  parsePaste,
  parseTable,
  reviewLinks,
  typeFromTitle,
} from "@/features/backlinks/links/paste"
import { bySheet, excelSheets, periodFor, periodOf, reportCsv, reportFileName } from "@/features/backlinks/links/sheet"
import { FileProblem, readXlsx, writeXlsx } from "@/features/backlinks/links/xlsx"
import { companyFile } from "./fixtures/company-sheet.mjs"

const TODAY = "2026-12-31"
const short = (p) => p.links.map((l) => [l.type, l.siteName, l.url])
const cells = (...t) => t.map((text) => ({ text }))

test("a tab or title bar names the type", () => {
  for (const [text, type] of [
    ["Blog Submission", "blog_submission"],
    ["Blog Sharing Report for Dmdskinsciences.com", "blog_sharing"],
    ["Image Sharing", "image_sharing"],
    ["Profile Creation", "profile_creation"],
    ["Q&A Submission", "qa_submission"],
    ["QA", "qa_submission"],
    ["Guest article", "guest_article"],
    ["video_sharing", "video_sharing"],
    ["Sheet1", null],
    [null, null],
  ])
    assert.equal(typeFromTitle(text), type, String(text))
})

test("a site gives the likely type, and an unknown one gives none", () => {
  for (const [url, type] of [
    ["https://pin.it/3abc", "image_sharing"],
    ["https://www.pinterest.co.uk/pin/1", "image_sharing"],
    ["https://skincare.quora.com/x", "qa_submission"],
    ["https://www.linkedin.com/company/x", "profile_creation"],
    ["https://www.linkedin.com/pulse/x", "blog_sharing"],
    ["https://name.medium.com/post", "blog_sharing"],
    ["https://notreddit.com/x", null],
    ["https://example.com/post", null],
  ])
    assert.equal(guessType(url), type, url)
})

test("a date is read only when it can't mean two days", () => {
  for (const [text, day] of [
    ["Weekly_Work_Report_Dmdskinsciences.com_21-Nov-2026.xlsx", "2026-11-21"],
    ["report 2026-11-21", "2026-11-21"],
    ["Nov 21, 2026", "2026-11-21"],
    ["21st November 2026", "2026-11-21"],
    ["21/11/2026", "2026-11-21"],
    ["11/21/2026", "2026-11-21"],
    ["05/06/2026", null],
    ["31-Feb-2026", null],
    ["report.xlsx", null],
  ])
    assert.equal(findDate(text), day, text)
})

test("plain lines: numbers, bullets, notes, and a site beside its link", () => {
  const p = parsePaste(
    [
      "Blog Sharing Report for dmd.com",
      "1. https://a.com/post/1.",
      "- see (https://en.wikipedia.org/wiki/Soap_(bar)), thanks",
      "https://dev.to  https://dev.to/dmd/post",
      "Image Sharing",
      "pin.it/3abc",
      "https://x.com/1, https://y.com/2",
      "still waiting for approval",
      "",
    ].join("\n"),
  )
  assert.deepEqual(
    p.links.map((l) => [l.type, l.url]),
    [
      ["blog_sharing", "https://a.com/post/1"],
      ["blog_sharing", "https://en.wikipedia.org/wiki/Soap_(bar)"],
      ["blog_sharing", "https://dev.to/dmd/post"],
      ["image_sharing", "https://pin.it/3abc"],
      ["image_sharing", "https://x.com/1"],
      ["image_sharing", "https://y.com/2"],
    ],
  )
  assert.deepEqual(p.noLink, ["still waiting for approval"])
})

test("a block copied from Google Sheets, with its title and column names", () => {
  const p = parsePaste(
    "Profile Creation Report for dmd.com\t\t\nS.No\tWebsite\tApproved Links\n1\thttps://www.Luma.com/\thttps://luma.com/user/dmd\n2\tProduct Hunt\t\"https://www.producthunt.com/@dmd\"\n3\tdev.to\tpending\n",
  )
  assert.deepEqual(short(p), [
    ["profile_creation", "luma.com", "https://luma.com/user/dmd"],
    ["profile_creation", "Product Hunt", "https://www.producthunt.com/@dmd"],
  ])
  assert.deepEqual(p.noLink, ["3 · dev.to · pending"])
})

test("columns: the page linked to is never taken for the live link", () => {
  const p = parseCsv(
    'Type,Website,Page linked to,Live Link,Date\r\nQ&A Submission,"Quora, Inc",https://dmd.com/soap,https://quora.com/a,2026-11-20\r\nVideo sharing,b.com,https://dmd.com/x,,\r\n',
  )
  assert.deepEqual(p.links, [
    { url: "https://quora.com/a", siteName: "Quora, Inc", type: "qa_submission", liveOn: "2026-11-20", title: null, targetUrl: "https://dmd.com/soap" },
  ])
  assert.equal(p.noLink.length, 1)
  assert.equal(parseTable({ name: "Links", rows: [cells("URL", "Date"), cells("https://a.com/x", "46347")] }).links[0].liveOn, "2026-11-21")
})

test("a section without a known type doesn't take the one above it", () => {
  const rows = [cells("Blog Sharing Report for x"), cells("1", "a.com", "https://a.com/1"), cells("Press Release Report for x"), cells("1", "b.com", "https://b.com/1")]
  assert.deepEqual(parseTable({ name: null, rows }).links.map((l) => l.type), ["blog_sharing", null])
})

test("the preview marks saved, repeated, own and broken links", () => {
  const link = (url, o = {}) => ({ url, siteName: null, type: null, liveOn: null, title: null, targetUrl: null, ...o })
  const r = reviewLinks(
    [
      link("https://a.com/1"),
      link("https://www.a.com/1/?utm_source=x", { type: "blog_sharing", siteName: "A" }),
      link("https://b.com/2"),
      link("https://shop.dmd.com/x"),
      link("https://notdmd.com/x", { liveOn: "2027-05-01" }),
      link("https://localhost/x"),
    ],
    { saved: new Set(["b.com/2"]), ownHost: hostOf("www.dmd.com"), today: TODAY },
  )
  assert.deepEqual(r.map((x) => x.state), ["new", "twice", "saved", "own", "new", "invalid"])
  assert.equal(r[0].type, "blog_sharing")
  assert.equal(r[4].liveOn, null)
})

const importFile = (bytes, saved = new Set()) =>
  reviewLinks(
    readXlsx(bytes).flatMap((t) => parseTable(t).links),
    { saved, ownHost: "dmdskinsciences.com", today: TODAY },
  )

test("the outside company's file imports once, with its types and hidden addresses", () => {
  const rows = importFile(companyFile())
  assert.deepEqual(
    rows.map((r) => [r.state, r.type, r.siteName, r.url]),
    [
      ["new", "blog_submission", "write.as", "https://write.as/dmd/one"],
      ["new", "blog_sharing", "symbaloo.com", "https://www.symbaloo.com/mix/dmd?a=1&b=2"],
      ["twice", "blog_sharing", "symbaloo.com", "https://www.symbaloo.com/mix/dmd?a=1&b=2"],
      ["new", "blog_sharing", "band.us", "https://band.us/band/1"],
    ],
  )
  const again = importFile(companyFile(), new Set(rows.map((r) => r.key)))
  assert.equal(again.filter((r) => r.state === "new").length, 0)
})

const reportLink = (o) => ({
  source: "post", id: o.url, sheet: "blog_sharing", siteName: "a.com", title: null, liveOn: "2026-11-20", targetUrl: null,
  gone: false, madeBy: "team", counted: true, onTopic: true, who: "Ana", ...o,
})
const report = [
  reportLink({ url: "https://a.com/1?x=1&y=<2>z", siteName: "=cmd|' /C calc'!A0" }),
  reportLink({ url: "https://a.com/gone", gone: true }),
  reportLink({ url: "https://quora.com/a", sheet: "qa_submission", siteName: "Quora \u0007 “café” 🙂" }),
  reportLink({ url: "https://p.com/dmd", sheet: "profile_creation", siteName: "p.com" }),
]

test("the Excel export has the sheet's shape and reads back the same", () => {
  const sheets = excelSheets(report, "dmdskinsciences.com", false)
  assert.deepEqual(sheets.map((s) => [s.name, s.title, s.columns[2].header, s.rows.length]), [
    ["Blog Sharing", "Blog Sharing Report for dmdskinsciences.com", "Live Link", 1],
    ["Profile Creation", "Profile Creation Report for dmdskinsciences.com", "Approved Links", 1],
    ["Q&A Submission", "Q&A Submission Report for dmdskinsciences.com", "Live Link", 1],
  ])
  const back = readXlsx(writeXlsx(sheets))
  assert.deepEqual(back.map((t) => t.name), ["Blog Sharing", "Profile Creation", "Q&A Submission"])
  assert.deepEqual(back[0].rows[2], [{ text: "1" }, { text: "=cmd|' /C calc'!A0" }, { text: "https://a.com/1?x=1&y=<2>z", link: "https://a.com/1?x=1&y=<2>z" }])
  assert.equal(back[2].rows[2][1].text, "Quora  “café” 🙂")
  const more = readXlsx(writeXlsx(excelSheets(report, "x.com", true))).flatMap((t) => parseTable(t).links)
  assert.deepEqual(more.map((l) => [l.type, l.liveOn]), [["blog_sharing", "2026-11-20"], ["profile_creation", "2026-11-20"], ["qa_submission", "2026-11-20"]])
})

test("the CSV can't run a formula and reads back every link", () => {
  const csv = reportCsv(report)
  assert.match(csv, /,'=cmd/)
  assert.match(csv, /Gone/)
  const back = parseCsv(csv)
  assert.deepEqual(new Set(back.links.map((l) => l.url)), new Set(report.map((l) => l.url)))
  assert.equal(back.links[0].siteName, "=cmd|' /C calc'!A0")
})

test("a file that isn't a spreadsheet, or is too big inside, is refused in plain words", () => {
  assert.throws(() => readXlsx(strToU8("hello")), FileProblem)
  assert.throws(() => readXlsx(zipSync({ "a.txt": strToU8("x") })), FileProblem)
  assert.throws(() => readXlsx(new Uint8Array([0x50, 0x4b, 1, 2, 3])), FileProblem)
  assert.throws(() => readXlsx(new Uint8Array(2 * 1024 * 1024 + 1)), /larger than 2 MB/)
  const bomb = zipSync({ "xl/workbook.xml": new Uint8Array(41 * 1024 * 1024) })
  assert.throws(() => readXlsx(bomb), /too big/)
})

test("the period: a week, a month or everything, never the future", () => {
  const w = periodOf({ week: "2026-11-19" }, TODAY)
  assert.deepEqual([w.from, w.to, w.label, w.prev, w.next], ["2026-11-16", "2026-11-22", "Week of Nov 16 – Nov 22", "&week=2026-11-09", "&week=2026-11-23"])
  const now = periodOf({ week: "2030-01-01" }, TODAY)
  assert.deepEqual([now.from, now.next, now.current], ["2026-12-28", null, true])
  assert.equal(periodOf({ week: "2026-12-21" }, TODAY).next, "")
  const m = periodOf({ view: "month", month: "2026-02" }, TODAY)
  assert.deepEqual([m.from, m.to, m.next], ["2026-02-01", "2026-02-28", "&view=month&month=2026-03"])
  assert.equal(periodOf({ view: "month", month: "x" }, TODAY).from, "2026-12-01")
  assert.equal(periodOf({ view: "all" }, TODAY).to, TODAY)
  assert.equal(reportFileName("dmdskinsciences.com", w, TODAY), "Link_Report_dmdskinsciences.com_2026-11-16_to_2026-11-22")
  assert.equal(bySheet(report)[0].rows.length, 2)
  assert.equal(bySheet([report[1], report[0]])[0].rows[1].gone, true, "gone links come last")
  assert.equal(periodFor(["2026-11-17", "2026-11-22"], TODAY), "&week=2026-11-16")
  assert.equal(periodFor([TODAY], TODAY), "")
  assert.equal(periodFor(["2026-11-17", "2026-12-01"], TODAY), "&view=all")
})
