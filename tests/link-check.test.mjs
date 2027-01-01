import assert from "node:assert/strict"
import { test } from "node:test"

import { checkView } from "@/features/backlinks/links/check-view"
import { excelSheets, reportCsv } from "@/features/backlinks/links/sheet"
import { judgeLink } from "@/features/backlinks/links/find-link"

const CLIENT = { host: "acmeskin.com", name: "Acme Skin Care, LLC" }
const URL_ = "https://site.org/posts/12"
const page = (html, extra = {}) => ({
  status: "ok", httpStatus: 200, finalUrl: URL_, error: null, html, robotsHeader: "", cut: false, ...extra,
})
const filler = "<p>" + "Words about the weather and the garden. ".repeat(20) + "</p>"
const look = (html, extra, url = URL_, client = CLIENT) => {
  const r = judgeLink(page(html, extra), client, url)
  return [r.pageState, r.linkState, r.indexable]
}
const a = (attrs, text = "Acme") => `${filler}<a ${attrs}>${text}</a>`

test("a clickable link and its mark", () => {
  for (const [attrs, state] of [
    ['href="https://www.acmeskin.com/"', "followed"],
    ['href="//shop.acmeskin.com/x"', "followed"],
    ["href=HTTPS://ACMESKIN.COM rel=noopener", "followed"],
    ['href="https://acmeskin.com" rel="nofollow noopener"', "nofollow"],
    ['href="https://acmeskin.com" rel="UGC nofollow"', "ugc"],
    ['href="https://acmeskin.com" rel="sponsored"', "sponsored"],
    ['href="https://site.org/out?url=https%3A%2F%2Facmeskin.com%2Fa"', "nofollow"],
  ])
    assert.deepEqual(look(a(attrs)), ["open", state, true], attrs)
})

test("the best of several links wins", () => {
  assert.equal(look(a('href="https://acmeskin.com" rel="nofollow"') + '<a href="https://acmeskin.com/b">b</a>')[1], "followed")
})

test("never followed when the page tells Google to follow nothing", () => {
  const link = a('href="https://acmeskin.com"')
  assert.deepEqual(look(`<meta name="robots" content="noindex, nofollow">${link}`), ["open", "nofollow", false])
  assert.deepEqual(look(`<meta name="robots" content="none">${link}`), ["open", "nofollow", false])
  assert.deepEqual(look(link, { robotsHeader: "noindex" }), ["open", "followed", false])
})

test("look-alikes aren't the client's link", () => {
  for (const attrs of [
    'href="https://notacmeskin.com"',
    'href="https://acmeskin.com.evil.net"',
    'href="https://facebook.com/sharer?u=https://acmeskin.com"',
    'href="/login?next=https://acmeskin.com"',
    'href="mailto:hi@acmeskin.com"',
  ])
    assert.notEqual(look(a(attrs, "x"))[1], "followed", attrs)
  assert.deepEqual(look(a('href="https://notacmeskin.com"', "x")), ["open", "not_found", true])
  // A link inside a comment, a script or a template isn't on the page.
  assert.equal(look(`${filler}<!-- <a href="https://acmeskin.com">x</a> -->`)[1], "not_found")
  assert.notEqual(look(`${filler}<template><a href="https://acmeskin.com">x</a></template>`)[1], "followed")
})

test("a name or address without a link", () => {
  assert.deepEqual(look(`${filler}<p>Try ACME Skin-Care today</p>`), ["open", "text_only", true])
  assert.deepEqual(look(`${filler}<p>www.acmeskin.com</p>`), ["open", "text_only", true])
  assert.deepEqual(look(filler), ["open", "not_found", true])
})

test("a page that can't be judged asks for a person", () => {
  const scripts = "<script>1</script>".repeat(4)
  assert.deepEqual(look(`<div id=app></div>${scripts}`), ["needs_js", "unknown", true])
  assert.equal(look(`${filler}<script>{"url":"https://acmeskin.com"}</script>`)[0], "needs_js")
  assert.equal(look("<title>Just a moment...</title>")[0], "blocked")
  assert.equal(look(`<title>Log in | Site</title>${filler}`)[0], "login_wall")
  assert.equal(look(filler, { finalUrl: "https://site.org/login?next=x" })[0], "login_wall")
  assert.deepEqual(look(filler, { cut: true }), ["open", "unknown", true])
  assert.deepEqual(look(filler, {}, URL_, { ...CLIENT, host: null }).slice(0, 2), ["open", "unknown"])
  for (const [status, state] of [["blocked", "blocked"], ["closed", "login_wall"], ["server_error", "error"], ["error", "error"], ["unsafe", "error"], ["not_html", "open"]])
    assert.deepEqual(look("", { status, httpStatus: null }).slice(0, 2), [state, "unknown"], status)
})

test("a missing page", () => {
  assert.equal(look("", { status: "gone", httpStatus: 404 })[0], "gone")
  assert.equal(look("", { status: "unresolvable", httpStatus: null })[0], "gone")
  for (const t of ["404 - Site", "Page not found | Site", "Oops! Page not found", "This post is no longer available", "Sorry, this page isn't available", "The page doesn’t exist"])
    assert.equal(look(`<title>${t}</title>${filler}`)[0], "gone", t)
  // An article about a missing thing is not a missing page.
  for (const t of ["How to fix lost luggage", "Why user profiles matter in 2026", "Found: the best skin care"])
    assert.equal(look(`<title>${t}</title>${filler}`)[0], "open", t)
  const home = judgeLink(page(filler, { finalUrl: "https://site.org/" }), CLIENT, URL_)
  assert.match(home.note, /front page/)
})

const row = (x) => ({
  gone: false, pageState: "open", linkState: "followed", indexable: true, checkedAt: "2027-01-01T00:00:00Z",
  checkNote: null, confirmedAt: null, checkFails: 0, ...x,
})

test("the words on screen, and when a person has to look", () => {
  const v = (x) => { const c = checkView(row(x)); return [c.label, c.needsLook] }
  assert.deepEqual(v({}), ["Followed link", false])
  assert.deepEqual(v({ checkedAt: null, pageState: null, linkState: null }), ["Not checked yet", false])
  assert.deepEqual(v({ linkState: "text_only" }), ["Name only, no link", true])
  assert.deepEqual(v({ linkState: "not_found" }), ["No link found", true])
  assert.deepEqual(v({ pageState: "blocked", linkState: "unknown" }), ["Check by hand", true])
  assert.deepEqual(v({ pageState: "blocked", linkState: "unknown", confirmedAt: "2027-01-01T00:00:00Z" }), ["Checked by hand", false])
  // One failed look never says a page is gone.
  assert.deepEqual(v({ pageState: "gone", linkState: "unknown", checkFails: 1 }), ["Page not found", false])
  assert.deepEqual(v({ pageState: "gone", linkState: "unknown", checkFails: 2, confirmedAt: "2027-01-01T00:00:00Z" }), ["Page gone", true])
  assert.deepEqual(v({ gone: true }), ["Gone", false])
  assert.equal(checkView(row({ indexable: false })).hidden, true)
  assert.equal(checkView(row({ indexable: null })).hidden, false)
})

test("the files carry the check", () => {
  const link = { ...row({ indexable: false }), source: "post", id: "1", sheet: "blog_sharing", siteName: "site.org", title: null, url: URL_, liveOn: "2027-01-01", targetUrl: null, madeBy: "team", counted: true, onTopic: null, who: null }
  const [plain] = excelSheets([link], "acmeskin.com", false)
  assert.deepEqual(plain.columns.map((c) => c.header), ["S.No", "Website", "Live Link"])
  const [more] = excelSheets([link], "acmeskin.com", true)
  assert.equal(more.columns.length, more.rows[0].length)
  assert.equal(more.rows[0].at(-1), "Followed link, hidden from Google")
  assert.match(reportCsv([link]), /Check[^]*Followed link, hidden from Google/)
})
