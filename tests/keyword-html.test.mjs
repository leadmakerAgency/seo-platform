import assert from "node:assert/strict"
import { test } from "node:test"

import { readArticle, readHtml } from "@/lib/keyword-match/html"
import { inOrder } from "@/lib/keyword-match/zones"

const URL_ = "https://example.com/car-insurance/"
const filler = "Plain words that fill the page so it counts as real content. ".repeat(8)

test("a modern page: head fields, zones, menus left out", () => {
  const { page, head } = readHtml(
    `<!doctype html><html lang="en-US"><head><title>Car Insurance &amp; More</title>
     <meta name="description" content="Cover for &quot;cars&quot;"><link rel="canonical" href="/car-insurance/"></head>
     <body><header><nav><a href="/menu">Menu insurance</a></nav></header>
     <main><h1>Car<br>Insurance</h1><p>First <b>bold</b>-ish paragraph.</p><h2>Why <em>us</em></h2>
     <ul><li>One</li><li>Two</li></ul><p>${filler}</p><img src="a.jpg" alt="A red car">
     <p>See <a href="/quote">get a quote</a>.</p><nav>In-page menu</nav><form>Send form</form></main>
     <footer>Footer insurance</footer><script>var x = "script insurance"</script></body></html>`,
    URL_,
  )
  assert.equal(page.seoTitle, "Car Insurance & More")
  assert.equal(page.meta, 'Cover for "cars"')
  assert.deepEqual(page.h1, ["Car Insurance"])
  assert.deepEqual(page.headings, ["Why us"])
  assert.deepEqual(page.text.slice(0, 3), ["First bold-ish paragraph.", "One", "Two"])
  assert.deepEqual(page.alts, ["A red car"])
  assert.deepEqual(page.links, [{ href: "https://example.com/quote", text: "get a quote" }])
  assert.ok(!JSON.stringify(page).match(/Menu|Footer|script|form/))
  assert.equal(head.canonical, "https://example.com/car-insurance/")
  assert.equal(head.lang, "en-US")
  assert.equal(head.noindex, false)
  assert.equal(head.jsOnly, false)
  assert.ok(head.allLinks.includes("https://example.com/menu"))
})

test("an old layout without <main>: whole class names only", () => {
  const { page } = readHtml(
    `<body><div class="site-header"><h1>Phoenix Plumber</h1><p>Call us</p></div><div id="menu">Menu</div>
     <div class="menu-item-page content"><p>${filler}</p></div><div class="sidebar">Side</div>
     <article><header><h2>Post title</h2></header><p>Post text</p></article><div id="footer">Foot</div></body>`,
    URL_,
  )
  assert.deepEqual(page.h1, ["Phoenix Plumber"])
  assert.deepEqual(page.headings, ["Post title"])
  assert.equal(page.text.length, 2)
  assert.equal(page.text[1], "Post text")
})

test("a nearly empty <main> doesn't hide the real content", () => {
  const { page } = readHtml(`<body><main><p>Short</p></main><div><p>${filler}</p></div></body>`, URL_)
  assert.equal(page.text.length, 2)
})

test("content inside a page-wide form or wrapper is kept", () => {
  const a = readHtml(`<body><form id="aspnetForm"><p>${filler}</p></form></body>`, URL_)
  assert.equal(a.page.text.length, 1)
  const b = readHtml(`<body><div class="header"><main><p>${filler}</p></main></div><p>After</p></body>`, URL_)
  assert.equal(b.page.text.length, 1)
})

test("hidden elements, code and unclosed tags", () => {
  const { page } = readHtml(`<main><p>One<p>Two<div hidden>No</div><div style="display: none">No</div><pre>code</pre><p>${filler}</main>`, URL_)
  assert.deepEqual(page.text.slice(0, 2), ["One", "Two"])
  assert.equal(page.text.length, 3)
})

test("a JavaScript shell and a hidden page are recognised", () => {
  const shell = readHtml(`<html><head><title>App</title><meta name="robots" content="noindex, follow"></head><body><div id="root"></div><script src="/a.js"></script></body></html>`, URL_)
  assert.equal(shell.head.jsOnly, true)
  assert.equal(shell.head.noindex, true)
})

test("an svg title isn't the page title, and the first title wins", () => {
  const { page } = readHtml(`<svg><title>Icon</title></svg><title>Real</title><title>Second</title>`, URL_)
  assert.equal(page.seoTitle, "Real")
})

test("very long pages are cut and marked", () => {
  const { page, head } = readHtml(`<main>${`<p>${"word ".repeat(200)}</p>`.repeat(100)}</main>`, URL_)
  assert.equal(head.cut, true)
  assert.ok(page.text.join("").length <= 60_000)
})

test("odd links and broken HTML never throw", () => {
  const { page, head } = readHtml(`<main><a href="javascript:x">a</a><a href="mailto:a@b.c">b</a><a href="http://[bad">c</a></div></p><p>${filler}`, URL_)
  assert.equal(page.links.length, 0)
  assert.equal(head.allLinks.length, 0)
  assert.equal(page.text.length, 2)
})

test("an article: its title is the main heading, its fields come from the form", () => {
  const page = readArticle({ title: "My post", seoTitle: " ", meta: "Meta", bodyHtml: "<h2>Part</h2><p>Text</p>" })
  assert.deepEqual(page.h1, ["My post"])
  assert.equal(page.seoTitle, "My post")
  assert.equal(page.meta, "Meta")
  assert.deepEqual(page.headings, ["Part"])
  assert.deepEqual(page.text, ["Text"])
})

test("the reading order can be rebuilt", () => {
  const { page } = readHtml(`<main><p>Intro</p><h1>Title</h1><p>A</p><h2>Part</h2><img alt="pic"><p>B</p><p>${filler}</p></main>`, URL_)
  assert.deepEqual(inOrder(page).slice(0, 5).map((b) => b.text), ["Intro", "Title", "A", "Part", "B"])
  assert.equal(inOrder({ ...page, order: undefined }).length, 6)
})
