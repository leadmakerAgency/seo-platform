import assert from "node:assert/strict"
import { test } from "node:test"

import { cleanUrl, kindOf, matchesPattern, parseRobots, parseSitemap, skipReason, urlKey } from "@/features/keyword-placement/urls"

const hosts = new Set(["example.com"])
const skip = (path, patterns) => skipReason(new URL(path, "https://www.example.com"), hosts, patterns)

test("one key per real page", () => {
  const same = [
    "https://example.com/car-insurance",
    "http://www.example.com/car-insurance/",
    "https://EXAMPLE.com/car-insurance#top",
    "https://example.com//car-insurance/?utm_source=x&gclid=1",
    "https://example.com/car-insurance/index.html",
  ]
  assert.deepEqual([...new Set(same.map((u) => urlKey(u)))], ["example.com/car-insurance"])
  assert.equal(urlKey("https://example.com/"), "example.com")
  assert.equal(urlKey("https://example.com"), "example.com")
  assert.notEqual(urlKey("https://example.com/a"), urlKey("https://blog.example.com/a"))
  assert.notEqual(urlKey("https://example.com/Page"), urlKey("https://example.com/page"))
})

test("addresses that are refused", () => {
  for (const u of ["ftp://example.com/a", "javascript:alert(1)", "https://user:pw@example.com/", "https://example.com:8443/", "not a url", "file:///etc/passwd"]) {
    assert.equal(cleanUrl(u), null, u)
  }
})

test("what is left out", () => {
  assert.equal(skip("/"), null)
  assert.equal(skip("/car-insurance"), null)
  assert.equal(skip("/about.html"), null)
  assert.equal(skip("/v2.0-release"), null)
  assert.equal(skip("/blog/tagged-vehicles"), null)
  assert.equal(skip("/apiary-supplies"), null)
  assert.equal(skip("/category/insurance/"), "archive")
  assert.equal(skip("/blog/page/3/"), "archive")
  assert.equal(skip("/feed/"), "archive")
  assert.equal(skip("/login"), "archive")
  assert.equal(skip("/file.pdf"), "file")
  assert.equal(skip("/photo.JPG"), "file")
  assert.equal(skip("/?s=car"), "query")
  assert.equal(skip("https://other.com/car"), "other_site")
  assert.equal(skip("https://example.com.evil.com/"), "other_site")
  assert.equal(skip("/de/auto", ["/de/"]), "pattern")
})

test("client patterns are plain text with *", () => {
  assert.equal(matchesPattern("/shop/hats", "/shop/"), true)
  assert.equal(matchesPattern("/old/shop/hats", "/shop/"), true)
  assert.equal(matchesPattern("/old/shop/hats", "/shop/*"), false)
  assert.equal(matchesPattern("/de/auto", "/de/*"), true)
  assert.equal(matchesPattern("/a/print", "*/print"), true)
  assert.equal(matchesPattern("/a/printer", "*/print"), false)
  assert.equal(matchesPattern("/a(b", "(b"), true)
  assert.equal(matchesPattern("/a", "  "), false)
})

test("page kinds", () => {
  assert.equal(kindOf(new URL("https://example.com/")), "home")
  assert.equal(kindOf(new URL("https://example.com/blog/")), "page")
  assert.equal(kindOf(new URL("https://example.com/blog/my-post")), "post")
  assert.equal(kindOf(new URL("https://example.com/services/auto")), "page")
})

test("robots.txt: our group, else *; the longest rule wins", () => {
  const txt = `
User-agent: BadBot
Disallow: /

User-agent: *
Disallow: /admin/
Disallow: /*.pdf$
Allow: /admin/public
Disallow:

Sitemap: https://example.com/sitemap.xml # main
sitemap: https://example.com/news.xml`
  const r = parseRobots(txt, "LeadMakerBot")
  assert.deepEqual(r.sitemaps, ["https://example.com/sitemap.xml", "https://example.com/news.xml"])
  assert.equal(r.allows("/"), true)
  assert.equal(r.allows("/admin/x"), false)
  assert.equal(r.allows("/admin/public/x"), true)
  assert.equal(r.allows("/a/b.pdf"), false)
  assert.equal(r.allows("/a/b.pdf.html"), true)

  const own = parseRobots("User-agent: *\nDisallow:\n\nUser-agent: leadmakerbot\nUser-agent: other\nDisallow: /private", "LeadMakerBot")
  assert.equal(own.allows("/private/a"), false)
  assert.equal(own.allows("/a"), true)
  assert.equal(parseRobots("User-agent: *\nDisallow: /", "LeadMakerBot").allows("/a"), false)
  assert.equal(parseRobots("", "LeadMakerBot").allows("/a"), true)
})

test("sitemaps: indexes, lists, images, CDATA and plain text", () => {
  const list = parseSitemap(`<urlset><url><loc>https://example.com/a?x=1&amp;y=2</loc><lastmod>2026-12-01</lastmod>
    <image:image><image:loc>https://example.com/a.jpg</image:loc></image:image></url><url><loc><![CDATA[ https://example.com/b ]]></loc></url></urlset>`)
  assert.equal(list.index, false)
  assert.deepEqual(list.entries, [
    { url: "https://example.com/a?x=1&y=2", lastmod: Date.parse("2026-12-01") },
    { url: "https://example.com/b", lastmod: null },
  ])
  const index = parseSitemap(`<?xml version="1.0"?><sitemapindex xmlns="x"><sitemap><loc>https://example.com/s1.xml</loc></sitemap></sitemapindex>`)
  assert.equal(index.index, true)
  assert.equal(index.entries.length, 1)
  assert.equal(parseSitemap("https://example.com/a\nhttps://example.com/b\n").entries.length, 2)
  assert.equal(parseSitemap("<html>Not found</html>").entries.length, 0)
})
