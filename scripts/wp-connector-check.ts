import assert from "node:assert/strict"

import {
  newKeyPair,
  publicKeyOf,
  releaseMessage,
  signRelease,
  verifyRelease,
} from "../wordpress-plugin/bin/sign.mjs"

import {
  cleanItem,
  scopesFrom,
  siteProblem,
  siteSnapshot,
} from "../src/features/wp-connector/inventory"
import {
  normalize,
  pageIssues,
  sameIssues,
  type PageForIssues,
} from "../src/features/wp-connector/issues"
import {
  cleanCanonical,
  cleanSeoFields,
  cleanSeoText,
} from "../src/features/wp-connector/seo-fields"
import {
  bestKeyword,
  checkSuggestion,
  checkSuggestions,
  keywordCount,
  pageText,
  truncateToWidth,
} from "../src/features/wp-connector/seo-suggest"
import { isLocked, planSync, stateAfter } from "../src/features/wp-connector/sync-plan"
import {
  buildLocalBusiness,
  findBusinessSchema,
  guessBusinessType,
  isBusinessType,
  openingHours,
  type BusinessProfile,
} from "../src/features/wp-connector/schema-build"
import {
  callSite,
  parseAnswer,
  transportUrl,
  type SiteTarget,
} from "../src/lib/wp-connector/client"
import {
  cleanVersionParam,
  compareVersions,
  pickRelease,
  releaseForPlugin,
  type ReleaseRow,
} from "../src/lib/wp-connector/releases"
import {
  canonicalString,
  signature,
  signedHeaders,
  verifySigned,
} from "../src/lib/wp-connector/sign"
import {
  isCallableSiteUrl,
  normalizeCode,
  normalizeSiteUrl,
  oneClickUrl,
  siteHost,
  versionAtLeast,
} from "../src/lib/wp-connector/site"

/**
 * Pure checks for the LeadMaker Connector (docs/plans/wp-connector/03 and 11).
 *   node scripts/wp-connector-check.ts
 * The signing vectors are the same ones wordpress-plugin/tests/smoke.php checks in PHP.
 */

const SECRET = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
let n = 0
async function group(name: string, fn: () => void | Promise<void>) {
  await fn()
  n++
  console.log(`✔ ${name}`)
}

async function main() {
  await group("signing vectors (shared with PHP)", () => {
    const c = canonicalString(
      "POST",
      "/lmc/v1/rpc",
      1767225600,
      "0123456789abcdef0123456789abcdef",
      '{"op":"ping","args":{},"request_id":"r1"}',
    )
    assert.equal(
      c,
      "POST\n/lmc/v1/rpc\n1767225600\n0123456789abcdef0123456789abcdef\n838b811a18ec40a79ff37c015b9bfb449eed1a893ca8e2370bf319903c42f6dc",
    )
    assert.equal(
      signature(SECRET, c),
      "9b751d8ae8a84e5f12ecbe018bb47e09868afa74519a1b94986c29f9d18459ac",
    )
    const e = canonicalString(
      "POST",
      "/api/wp/events",
      1767225600,
      "fedcba9876543210fedcba9876543210",
      '{"event":"deactivated"}',
    )
    assert.equal(
      signature(SECRET, e),
      "c5674fed8aeaec084684cd6c0c868449b39bde2e3b87b74ffe64bb348e188f67",
    )
  })

  await group("verifySigned: good, tampered, stale, wrong secret, malformed", () => {
    const body = '{"event":"deactivated"}'
    const h = signedHeaders({
      connectionId: "c",
      secret: SECRET,
      path: "/api/wp/events",
      body,
      now: 1767225600,
      nonce: "fedcba9876543210fedcba9876543210",
    })
    assert.equal(
      h["X-LMC-Signature"],
      "c5674fed8aeaec084684cd6c0c868449b39bde2e3b87b74ffe64bb348e188f67",
    )
    const base = {
      secret: SECRET,
      method: "POST",
      path: "/api/wp/events",
      body,
      timestamp: h["X-LMC-Timestamp"],
      nonce: h["X-LMC-Nonce"],
      signature: h["X-LMC-Signature"],
      now: 1767225600,
    }
    assert.deepEqual(verifySigned(base), { ok: true, nonce: "fedcba9876543210fedcba9876543210" })
    assert.equal(verifySigned({ ...base, body: '{"event":"disconnected"}' }).ok, false)
    assert.deepEqual(verifySigned({ ...base, now: 1767225600 + 301 }), {
      ok: false,
      reason: "stale",
    })
    assert.equal(verifySigned({ ...base, secret: "f".repeat(64) }).ok, false)
    assert.equal(
      verifySigned({ ...base, path: "/lmc/v1/rpc" }).ok,
      false,
      "path is part of the signature",
    )
    assert.deepEqual(verifySigned({ ...base, signature: "zz" }), { ok: false, reason: "missing" })
    assert.deepEqual(verifySigned({ ...base, nonce: null }), { ok: false, reason: "missing" })
  })

  await group("codes", () => {
    assert.equal(normalizeCode("lmc7f3kq9xp"), "LMC-7F3K-Q9XP")
    assert.equal(normalizeCode(" 7f3k q9xp "), "LMC-7F3K-Q9XP")
    assert.equal(normalizeCode("LMC-7F3K-Q9XP"), "LMC-7F3K-Q9XP")
    assert.equal(normalizeCode("LMC-7F3K-Q9XU"), null, "U isn't in the alphabet")
    assert.equal(normalizeCode("LMC-7F3K-Q9X"), null)
    assert.equal(normalizeCode("<script>"), null)
    assert.equal(normalizeCode(42), null)
  })

  await group("site addresses: public https only", () => {
    assert.equal(normalizeSiteUrl("Example.com"), "https://example.com")
    assert.equal(normalizeSiteUrl("https://www.Example.com/blog/?x=1#y"), "https://www.example.com")
    assert.equal(normalizeSiteUrl("http://example.com"), null)
    assert.equal(normalizeSiteUrl("https://192.168.1.10"), null)
    assert.equal(normalizeSiteUrl("https://localhost:8080"), null)
    assert.equal(normalizeSiteUrl("https://localhost:8080", true), "https://localhost:8080")
    assert.equal(normalizeSiteUrl("http://127.0.0.1:9400", true), "http://127.0.0.1:9400")
    assert.equal(normalizeSiteUrl("https://intranet.corp"), null)
    assert.equal(normalizeSiteUrl("https://user:pw@example.com"), null)
    assert.equal(normalizeSiteUrl("https://example.com:8443"), null)
    assert.equal(
      isCallableSiteUrl("https://169.254.169.254/latest"),
      false,
      "no metadata endpoints",
    )
    assert.equal(isCallableSiteUrl("https://[::1]/"), false)
    assert.equal(siteHost("https://WWW.Example.com/x"), "example.com")
    assert.equal(
      oneClickUrl("https://example.com/", "LMC-7F3K-Q9XP"),
      "https://example.com/wp-admin/admin.php?page=leadmaker-connector&lmc_code=LMC-7F3K-Q9XP",
    )
    assert.ok(
      versionAtLeast("1.0.0", "1.0.0") &&
        versionAtLeast("1.2.10", "1.2.9") &&
        !versionAtLeast("0.9.9", "1.0.0") &&
        !versionAtLeast(null, "1.0.0"),
    )
  })

  const target: SiteTarget = {
    id: "11111111-2222-3333-4444-555555555555",
    homeUrl: "https://example.org",
    siteUrl: "https://example.org/wp",
    restUrl: "https://example.org/wp-json/",
    ajaxUrl: "https://example.org/wp/wp-admin/admin-ajax.php",
    transport: null,
  }

  await group("transport URLs stay on the site's own host", () => {
    assert.equal(transportUrl(target, "rest"), "https://example.org/wp-json/lmc/v1/rpc")
    assert.equal(
      transportUrl(target, "rest_route"),
      "https://example.org/?rest_route=%2Flmc%2Fv1%2Frpc",
    )
    assert.equal(
      transportUrl(target, "ajax"),
      "https://example.org/wp/wp-admin/admin-ajax.php?action=lmc_rpc",
    )
    const evil = {
      ...target,
      restUrl: "https://attacker.example.net/wp-json/",
      ajaxUrl: "https://10.0.0.5/admin-ajax.php",
    }
    assert.equal(
      transportUrl(evil, "rest"),
      "https://example.org/wp-json/lmc/v1/rpc",
      "a foreign REST URL is ignored",
    )
    assert.equal(
      transportUrl(evil, "ajax"),
      "https://example.org/wp/wp-admin/admin-ajax.php?action=lmc_rpc",
    )
  })

  type Call = { url: string; init: RequestInit }
  const fake = (handler: (url: string, init?: RequestInit) => { status: number; body: string }) => {
    const calls: Call[] = []
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} })
      const r = handler(String(url), init)
      return new Response(r.body, {
        status: r.status,
        headers: { "content-type": "application/json" },
      })
    }) as typeof fetch
    return { calls, fetcher }
  }
  const okBody = JSON.stringify({ ok: true, data: { wp_version: "7.1" }, plugin_version: "1.0.0" })

  await group("callSite: signed POST, no redirects, first transport wins", async () => {
    const { calls, fetcher } = fake(() => ({ status: 200, body: okBody }))
    const r = await callSite(target, SECRET, "ping", {}, { fetcher })
    assert.ok(r.ok && r.transport === "rest" && r.pluginVersion === "1.0.0")
    assert.equal(calls.length, 1)
    const h = calls[0].init.headers as Record<string, string>
    assert.equal(calls[0].init.method, "POST")
    assert.equal(calls[0].init.redirect, "manual")
    const v = verifySigned({
      secret: SECRET,
      method: "POST",
      path: "/lmc/v1/rpc",
      body: String(calls[0].init.body),
      timestamp: h["X-LMC-Timestamp"],
      nonce: h["X-LMC-Nonce"],
      signature: h["X-LMC-Signature"],
    })
    assert.ok(v.ok, "the plugin can verify what we send")
    assert.equal(JSON.parse(String(calls[0].init.body)).op, "ping")
  })

  await group("callSite: falls back REST → ?rest_route → admin-ajax", async () => {
    const { calls, fetcher } = fake((url) =>
      url.includes("/wp-json/")
        ? { status: 404, body: JSON.stringify({ code: "rest_no_route" }) }
        : url.includes("rest_route")
          ? { status: 403, body: "<html>Blocked by Wordfence</html>" }
          : { status: 200, body: okBody },
    )
    const r = await callSite(target, SECRET, "ping", {}, { fetcher })
    assert.ok(r.ok && r.transport === "ajax")
    assert.equal(calls.length, 3)
    const nonces = new Set(
      calls.map((c) => (c.init.headers as Record<string, string>)["X-LMC-Nonce"]),
    )
    assert.equal(nonces.size, 3, "a fresh nonce per request")
  })

  await group("callSite: remembered transport first; plugin errors end the search", async () => {
    const { calls, fetcher } = fake(() => ({
      status: 403,
      body: JSON.stringify({ ok: false, error: { code: "scope_disabled", message: "off" } }),
    }))
    const r = await callSite(
      { ...target, transport: "ajax" },
      SECRET,
      "seo.update",
      {},
      { fetcher },
    )
    assert.ok(!r.ok && r.code === "scope_disabled" && r.transport === "ajax")
    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.includes("action=lmc_rpc"))
  })

  await group("callSite: a conflict keeps the site's current values", async () => {
    const { fetcher } = fake(() => ({
      status: 409,
      body: JSON.stringify({
        ok: false,
        error: {
          code: "conflict",
          message: "changed",
          details: { fields: ["title"], current: { title: "Edited in WP", noindex: false } },
        },
      }),
    }))
    const r = await callSite(target, SECRET, "seo.update", {}, { fetcher })
    assert.ok(!r.ok && r.code === "conflict")
    assert.deepEqual(r.details, {
      fields: ["title"],
      current: { title: "Edited in WP", noindex: false },
    })
    const plain = fake(() => ({
      status: 400,
      body: JSON.stringify({ ok: false, error: { code: "invalid", message: "x", details: [1] } }),
    }))
    const r2 = await callSite(target, SECRET, "seo.update", {}, { fetcher: plain.fetcher })
    assert.ok(!r2.ok && r2.details === undefined, "details must be an object")
  })

  await group("callSite: PHP notices around the answer don't break it", async () => {
    const body = JSON.stringify({ ok: true, data: { a: "}{" }, plugin_version: "1.0.0" })
    assert.deepEqual(parseAnswer(body)?.data, { a: "}{" })
    assert.deepEqual(
      parseAnswer(`<br />
<b>Deprecated</b>: Function x() is deprecated in <b>/a.php</b>
${body}`)?.data,
      { a: "}{" },
    )
    assert.equal(
      parseAnswer(`﻿${body}
<!-- cached -->`)?.ok,
      true,
    )
    assert.equal(parseAnswer("<html>Access denied</html>"), null)
    assert.equal(parseAnswer(""), null)
    assert.equal(parseAnswer("[1,2]"), null)
    const { fetcher } = fake(() => ({
      status: 200,
      body: `Notice: something
${okBody}`,
    }))
    const r = await callSite(target, SECRET, "ping", {}, { fetcher })
    assert.ok(r.ok, "a notice before the JSON is not a firewall block")
  })

  await group("callSite: a site with a wrong clock is signed for again with its time", async () => {
    const siteNow = Math.floor(Date.now() / 1000) - 3600
    const { calls, fetcher } = fake((_url, init) => {
      const ts = Number(new Headers(init?.headers).get("x-lmc-timestamp"))
      return Math.abs(ts - siteNow) <= 300
        ? { status: 200, body: okBody }
        : {
            status: 401,
            body: JSON.stringify({
              ok: false,
              error: { code: "bad_signature", message: "x", details: { time: siteNow } },
            }),
          }
    })
    const r = await callSite(target, SECRET, "seo.update", {}, { fetcher })
    assert.ok(r.ok)
    assert.equal(calls.length, 2, "one retry")
    const wrongSecret = fake(() => ({
      status: 401,
      body: JSON.stringify({ ok: false, error: { code: "bad_signature", message: "x" } }),
    }))
    const r2 = await callSite(target, SECRET, "ping", {}, { fetcher: wrongSecret.fetcher })
    assert.ok(!r2.ok && r2.code === "bad_signature")
    assert.equal(wrongSecret.calls.length, 1, "no retry without the site's time")
    const sameClock = fake(() => ({
      status: 401,
      body: JSON.stringify({
        ok: false,
        error: {
          code: "bad_signature",
          message: "x",
          details: { time: Math.floor(Date.now() / 1000) },
        },
      }),
    }))
    await callSite(target, SECRET, "ping", {}, { fetcher: sameClock.fetcher })
    assert.equal(sameClock.calls.length, 1, "no retry when the clocks agree")
  })

  await group("SEO fields: the plugin's checks", () => {
    const home = "https://example.com"
    assert.equal(cleanSeoText("  <b>Best</b>\tplumber \n in   Leeds "), "Best plumber in Leeds")
    assert.equal(
      cleanSeoText("%%title%% %%sep%% %sitename% %de"),
      "%%title%% %%sep%% %sitename% %de",
    )
    assert.deepEqual(
      cleanSeoFields({ title: " New ", noindex: true, description: null }, { homeUrl: home }),
      { ok: true, fields: { title: "New", noindex: true, description: "" } },
    )
    assert.ok(!cleanSeoFields({}, { homeUrl: home }).ok)
    assert.ok(!cleanSeoFields(null, { homeUrl: home }).ok)
    assert.ok(!cleanSeoFields({ robots: "x" }, { homeUrl: home }).ok)
    assert.ok(!cleanSeoFields({ noindex: "yes" }, { homeUrl: home }).ok)
    assert.ok(!cleanSeoFields({ title: 5 }, { homeUrl: home }).ok)
    assert.ok(!cleanSeoFields({ title: "x".repeat(601) }, { homeUrl: home }).ok)
    assert.ok(cleanSeoFields({ title: "é".repeat(600) }, { homeUrl: home }).ok)
    assert.ok(cleanSeoFields({ title: "😀".repeat(600) }, { homeUrl: home }).ok, "code points")
    assert.ok(!cleanSeoFields({ focus_keyword: "k".repeat(201) }, { homeUrl: home }).ok)
    const other = cleanSeoFields({ title: "x" }, { homeUrl: home, supports: [] })
    assert.ok(!other.ok && /can't edit the SEO plugin/.test(other.error))
    const tsf = cleanSeoFields({ focus_keyword: "plumber" }, { homeUrl: home, supports: ["title"] })
    assert.ok(!tsf.ok && /no focus keyword field/.test(tsf.error))
    assert.equal(cleanCanonical("https://www.example.com/a", home), "https://www.example.com/a")
    assert.equal(cleanCanonical("http://example.com/a?b=1", home), "http://example.com/a?b=1")
    assert.equal(cleanCanonical("https://other.com/a", home), null)
    assert.equal(cleanCanonical("javascript:alert(1)", home), null)
    assert.equal(cleanCanonical("https://u:p@example.com/", home), null)
    assert.equal(cleanCanonical("/relative", home), null)
    assert.ok(!cleanSeoFields({ canonical: "https://evil.com/" }, { homeUrl: home }).ok)
    assert.deepEqual(cleanSeoFields({ canonical: "" }, { homeUrl: home }), {
      ok: true,
      fields: { canonical: "" },
    })
  })

  await group("callSite: readable failures", async () => {
    const missing = fake((url) =>
      url.includes("action=lmc_rpc")
        ? { status: 400, body: "0" }
        : { status: 404, body: JSON.stringify({ code: "rest_no_route" }) },
    )
    const a = await callSite(target, SECRET, "ping", {}, { fetcher: missing.fetcher })
    assert.ok(!a.ok && a.code === "plugin_missing")

    const blocked = fake(() => ({ status: 403, body: "<html>Access denied</html>" }))
    const b = await callSite(target, SECRET, "ping", {}, { fetcher: blocked.fetcher })
    assert.ok(!b.ok && b.code === "blocked" && /firewall/i.test(b.message))

    const redirect = fake(() => ({ status: 301, body: "" }))
    const c = await callSite(target, SECRET, "ping", {}, { fetcher: redirect.fetcher })
    assert.ok(!c.ok && c.code === "blocked", "redirects aren't followed")

    let tries = 0
    const down = (async () => {
      tries++
      throw new TypeError("fetch failed")
    }) as typeof fetch
    const d = await callSite(target, SECRET, "ping", {}, { fetcher: down, read: true })
    assert.ok(!d.ok && d.code === "unreachable")
    assert.equal(tries, 6, "read ops retry once per transport")

    const e = await callSite(
      { ...target, homeUrl: "https://10.0.0.5" },
      SECRET,
      "ping",
      {},
      { fetcher: down },
    )
    assert.ok(!e.ok && e.code === "unsafe_url")
  })

  // ---- Phase 4: issues, sync planning, input cleaning --------------------------------------

  const page = (over: Partial<PageForIssues> & { id: number }): PageForIssues => ({
    type: "page",
    status: "publish",
    title: "A normal page title that is long enough",
    seoTitle: `Pool cleaning in Phoenix ${over.id} | Acme Pools`,
    seoDescription: `Weekly pool cleaning in Phoenix from a local team (${over.id}): chemicals, filters and repairs.`,
    seoTemplate: false,
    focusKeyword: "pool cleaning",
    noindex: false,
    isFrontPage: false,
    isPostsPage: false,
    inMenu: false,
    wordCount: 800,
    builder: null,
    passwordProtected: false,
    deleted: false,
    ...over,
  })
  const issuesOf = (pages: PageForIssues[], supportsFocus = true) =>
    pageIssues(pages, { supportsFocus })

  await group("issues: an SEO plugin we can't read gets no title or description issues", () => {
    const bare = page({
      id: 1,
      seoTitle: null,
      seoDescription: null,
      focusKeyword: null,
      wordCount: 20,
    })
    assert.deepEqual(pageIssues([bare], { supportsFocus: false, seoReadable: false }).get(1), [
      "thin_content",
    ])
    assert.ok(pageIssues([bare], { supportsFocus: false }).get(1)?.includes("missing_description"))
  })

  await group("issues: a good page has none; limits are exact", () => {
    assert.deepEqual(issuesOf([page({ id: 1 })]).get(1), [])
    const t60 = "x".repeat(60)
    const t61 = "x".repeat(61)
    const t25 = "y".repeat(25)
    const t24 = "y".repeat(24)
    assert.deepEqual(issuesOf([page({ id: 1, seoTitle: t60 })]).get(1), [])
    assert.deepEqual(issuesOf([page({ id: 1, seoTitle: t61 })]).get(1), ["title_long"])
    assert.deepEqual(issuesOf([page({ id: 1, seoTitle: t25 })]).get(1), [])
    assert.deepEqual(issuesOf([page({ id: 1, seoTitle: t24 })]).get(1), ["title_short"])
    assert.deepEqual(issuesOf([page({ id: 1, seoDescription: "d".repeat(160) })]).get(1), [])
    assert.deepEqual(issuesOf([page({ id: 1, seoDescription: "d".repeat(161) })]).get(1), [
      "description_long",
    ])
    assert.deepEqual(issuesOf([page({ id: 1, seoDescription: "d".repeat(70) })]).get(1), [])
    assert.deepEqual(issuesOf([page({ id: 1, seoDescription: "d".repeat(69) })]).get(1), [
      "description_short",
    ])
    assert.deepEqual(
      issuesOf([page({ id: 1, seoTitle: "é".repeat(60) })]).get(1),
      [],
      "characters, not bytes",
    )
  })

  await group("issues: missing fields, fallback title, templates", () => {
    assert.deepEqual(
      issuesOf([page({ id: 1, seoTitle: null })]).get(1),
      [],
      "the post title is the fallback",
    )
    assert.deepEqual(issuesOf([page({ id: 1, seoTitle: null, title: "  " })]).get(1), [
      "missing_title",
    ])
    assert.deepEqual(issuesOf([page({ id: 1, seoDescription: null })]).get(1), [
      "missing_description",
    ])
    // A template ("%%title%% | Acme") can't be measured: no length or duplicate checks.
    const tpl = issuesOf([
      page({
        id: 1,
        seoTitle: "%%title%% %%sep%% %%sitename%%",
        seoTemplate: true,
        seoDescription: "%%excerpt%%",
      }),
      page({
        id: 2,
        seoTitle: "%%title%% %%sep%% %%sitename%%",
        seoTemplate: true,
        seoDescription: "%%excerpt%%",
      }),
    ])
    assert.deepEqual(tpl.get(1), [])
    assert.deepEqual(tpl.get(2), [])
    assert.deepEqual(issuesOf([page({ id: 1, focusKeyword: null })]).get(1), ["no_focus_keyword"])
    assert.deepEqual(
      issuesOf([page({ id: 1, focusKeyword: null })], false).get(1),
      [],
      "TSF has no focus keyword",
    )
  })

  await group("issues: duplicates ignore case, spacing and trailing separators", () => {
    const desc =
      "Weekly pool cleaning in Phoenix from a local team: chemicals, filters and repairs included."
    const r = issuesOf([
      page({ id: 1, seoTitle: "Pool Cleaning  in Phoenix | Acme Pools", seoDescription: desc }),
      page({ id: 2, seoTitle: "pool cleaning in phoenix | acme pools ", seoDescription: desc }),
      page({ id: 3, seoTitle: "Pool repairs in Phoenix | Acme Pools", seoDescription: desc }),
      page({
        id: 4,
        seoTitle: "Pool Cleaning in Phoenix | Acme Pools",
        seoDescription: desc,
        status: "draft",
      }),
      page({
        id: 5,
        seoTitle: "Pool Cleaning in Phoenix | Acme Pools",
        seoDescription: desc,
        noindex: true,
      }),
    ])
    assert.deepEqual(r.get(1), ["duplicate_title", "duplicate_description"])
    assert.deepEqual(r.get(2), ["duplicate_title", "duplicate_description"])
    assert.deepEqual(r.get(3), ["duplicate_description"], "same default description on all three")
    assert.deepEqual(r.get(4), [], "drafts are ignored")
    assert.deepEqual(r.get(5), [], "a noindex page isn't a duplicate in Google")
    assert.equal(normalize("Title – "), "title")
  })

  await group("issues: noindex on important pages, thin content", () => {
    const r = issuesOf([
      page({ id: 1, noindex: true, isFrontPage: true }),
      page({ id: 2, noindex: true, inMenu: true }),
      page({ id: 3, noindex: true, seoDescription: null, wordCount: 10 }),
      page({ id: 4, wordCount: 299 }),
      page({ id: 5, wordCount: 300 }),
      page({ id: 6, wordCount: null, builder: "elementor" }),
      page({ id: 7, wordCount: 50, builder: "elementor" }),
      page({ id: 8, wordCount: 0, isPostsPage: true }),
      page({ id: 9, wordCount: 10, type: "product" }),
      page({ id: 10, wordCount: 10, passwordProtected: true }),
      page({ id: 11, wordCount: 10, deleted: true }),
    ])
    assert.deepEqual(r.get(1), ["noindex_important"])
    assert.deepEqual(r.get(2), ["noindex_important"])
    assert.deepEqual(r.get(3), [], "an intentionally hidden page has no other issues")
    assert.deepEqual(r.get(4), ["thin_content"])
    assert.deepEqual(r.get(5), [])
    assert.deepEqual(r.get(6), [])
    assert.deepEqual(r.get(7), [], "builder pages: words aren't in post_content")
    assert.deepEqual(r.get(8), [], "the posts page has no content of its own")
    assert.deepEqual(r.get(9), [], "only pages and posts")
    assert.deepEqual(r.get(10), [])
    assert.deepEqual(r.get(11), [])
    assert.ok(sameIssues(["a", "b"], ["b", "a"]) && !sameIssues(["a"], ["a", "b"]))
  })

  await group("sync plan: first full, weekly full, 6-hourly changes, resume, lock", () => {
    const now = new Date("2026-12-01T12:00:00Z")
    const h = (n: number) => new Date(now.getTime() - n * 3600_000).toISOString()
    assert.equal(planSync({}, now)?.mode, "full")
    assert.equal(planSync({ last_full_at: h(24 * 8) }, now)?.mode, "full")
    assert.equal(planSync({ last_full_at: h(24), last_incremental_at: h(1) }, now), null)
    const inc = planSync({ last_full_at: h(24), last_incremental_at: h(7) }, now)
    assert.equal(inc?.mode, "incremental")
    assert.equal(
      inc?.since,
      new Date(Date.parse(h(7)) - 5 * 60_000).toISOString(),
      "5 minutes of slack",
    )
    assert.equal(
      planSync({ last_full_at: h(24), last_incremental_at: h(1) }, now, "incremental", 30 * 60_000)
        ?.mode,
      "incremental",
    )
    assert.equal(
      planSync(
        { last_full_at: h(24), last_incremental_at: h(0.25) },
        now,
        "incremental",
        30 * 60_000,
      ),
      null,
    )
    assert.equal(
      planSync({ last_full_at: h(24), last_incremental_at: h(0.25) }, now, "incremental", 0)?.mode,
      "incremental",
    )
    assert.equal(planSync({ last_full_at: h(1) }, now, "full")?.mode, "full")
    const resume = planSync(
      { mode: "full", started_at: h(1), page: 7, after_id: 612, last_full_at: h(24 * 3) },
      now,
    )
    assert.deepEqual(
      [resume?.mode, resume?.page, resume?.afterId, resume?.startedAt, resume?.resumed],
      ["full", 7, 612, h(1), true],
    )
    assert.equal(planSync({}, now)?.afterId, 0, "a new run starts at the first item")
    assert.ok(isLocked({ running_at: new Date(now.getTime() - 60_000).toISOString() }, now))
    assert.ok(
      !isLocked({ running_at: new Date(now.getTime() - 4 * 60_000).toISOString() }, now),
      "a stale lock expires",
    )
  })

  await group("sync state after a run", () => {
    const plan = {
      mode: "full" as const,
      startedAt: "2026-12-01T12:00:00.000Z",
      page: 1,
      afterId: 0,
      since: null,
      resumed: false,
    }
    assert.deepEqual(
      stateAfter({}, plan, { done: false, nextPage: 4, afterId: 311, total: 900, error: null }),
      {
        last_full_at: undefined,
        last_incremental_at: undefined,
        total: 900,
        mode: "full",
        started_at: plan.startedAt,
        page: 4,
        after_id: 311,
        since: undefined,
      },
    )
    const done = stateAfter({ total: 900 }, plan, {
      done: true,
      nextPage: 1,
      afterId: 0,
      total: 901,
      error: null,
    })
    assert.equal(done.last_full_at, plan.startedAt)
    assert.equal(done.last_incremental_at, plan.startedAt)
    assert.equal(done.page, undefined)
    assert.equal(done.after_id, undefined)
    const failed = stateAfter({}, plan, {
      done: false,
      nextPage: 3,
      afterId: 200,
      total: null,
      error: "blocked",
    })
    assert.deepEqual([failed.page, failed.after_id, failed.last_error], [3, 200, "blocked"])
    const inc = { ...plan, mode: "incremental" as const, since: "2026-12-01T05:55:00.000Z" }
    const incDone = stateAfter({ last_full_at: "x" }, inc, {
      done: true,
      nextPage: 1,
      afterId: 0,
      total: 3,
      error: null,
    })
    assert.deepEqual([incDone.last_full_at, incDone.last_incremental_at], ["x", inc.startedAt])
  })

  await group("cleaning plugin input", () => {
    const good = cleanItem({
      id: 12,
      type: "page",
      status: "publish",
      title: "  Home  ",
      url: "https://acme.example.org/",
      modified_gmt: "2026-11-30T10:00:00Z",
      word_count: 420,
      seo: { title: "Acme", noindex: true, template: true },
      is_front_page: true,
    })
    assert.equal(good?.title, "Home")
    assert.equal(good?.seo.noindex, true)
    assert.equal(good?.is_front_page, true)
    assert.equal(cleanItem({ id: 0, type: "page", status: "publish" }), null)
    assert.equal(cleanItem({ id: 1, type: "Page Type", status: "publish" }), null)
    assert.equal(cleanItem({ id: 1, type: "page", status: "deleted" }), null)
    const evil = cleanItem({
      id: 3,
      type: "post",
      status: "draft",
      url: "javascript:alert(1)",
      featured_image_url: "data:image/png;base64,AAA",
      modified_gmt: "yesterday",
      word_count: -5,
      builder: "<b>",
      seo: { noindex: "yes", title: { x: 1 } },
      is_front_page: "true",
    })
    assert.deepEqual(
      [
        evil?.url,
        evil?.featured_image_url,
        evil?.modified_gmt,
        evil?.word_count,
        evil?.builder,
        evil?.seo.noindex,
        evil?.seo.title,
        evil?.is_front_page,
      ],
      [null, null, null, null, null, false, null, false],
    )
    assert.equal(
      cleanItem({ id: 4, type: "post", status: "publish", title: "x".repeat(900) })?.title.length,
      500,
    )
  })

  await group("site snapshot and problems", () => {
    const snap = siteSnapshot({
      name: "Acme",
      blog_public: false,
      https: true,
      theme: { name: "Astra", version: "4.1", parent: null },
      seo_plugin: { slug: "yoast", name: "Yoast SEO", version: "26.1", supports_focus: true },
      cache_plugins: ["litespeed-cache", "<script>"],
      plugins: [
        { slug: "wordfence", name: "Wordfence", version: "8", active: true },
        { slug: "", name: "x" },
      ],
      counts: { post: 12, "bad key": 3 },
      sitemaps: { seo_plugin: "https://acme.example.org/sitemap_index.xml" },
      scopes: ["content.read", "seo.write", "drop table"],
    })!
    assert.equal(snap.blog_public, false)
    assert.deepEqual(snap.cache_plugins, ["litespeed-cache"])
    assert.equal(snap.plugins.length, 1)
    assert.deepEqual(snap.counts, { post: 12 })
    assert.deepEqual(snap.scopes, ["content.read", "seo.write"])
    assert.match(siteProblem(snap) ?? "", /Discourage search engines/)
    assert.equal(siteSnapshot({})?.blog_public, true, "missing isn't 'blocked'")
    assert.match(siteProblem({ blog_public: true, scopes: ["seo.write"] }) ?? "", /Read your pages/)
    assert.equal(siteProblem({ blog_public: true, scopes: ["content.read"] }), null)
    assert.deepEqual(scopesFrom(["content.read", 5, "x"]), ["content.read"])
    const withSupports = siteSnapshot({
      seo_plugin: { slug: "tsf", supports: ["title", "description", "robots", 3] },
    })
    assert.deepEqual(withSupports?.seo_plugin.supports, ["title", "description"])
    assert.equal(siteSnapshot({ seo_plugin: { slug: "yoast" } })?.seo_plugin.supports, undefined)
  })

  await group("releases: signing (the plugin verifies the same message in PHP)", () => {
    const key = newKeyPair()
    const other = newKeyPair()
    const hash = "ab".repeat(48)
    assert.equal(
      releaseMessage("1.0.1", hash),
      `leadmaker-connector
1.0.1
${hash}`,
    )
    assert.equal(publicKeyOf(key.seed), key.publicKey)
    const sig = signRelease(key.seed, "1.0.1", hash)
    assert.match(sig, /^[0-9a-f]{128}$/)
    assert.ok(verifyRelease(key.publicKey, "1.0.1", hash, sig))
    assert.ok(!verifyRelease(key.publicKey, "1.0.2", hash, sig), "the version is signed")
    assert.ok(!verifyRelease(key.publicKey, "1.0.1", "cd".repeat(48), sig), "the file is signed")
    assert.ok(!verifyRelease(other.publicKey, "1.0.1", hash, sig), "only our key")
    assert.ok(!verifyRelease(key.publicKey, "1.0.1", hash, "00".repeat(64)))
    assert.ok(!verifyRelease(key.publicKey, "1.0.1", hash, "nope"))
    assert.throws(() => signRelease("short", "1.0.1", hash))
    assert.throws(() => releaseMessage("1.0", hash))
  })

  await group("releases: which one a site is offered", () => {
    const row = (version: string, over: Partial<ReleaseRow> = {}): ReleaseRow => ({
      version,
      channel: "stable",
      zip_path: `leadmaker-connector/${version}/leadmaker-connector.zip`,
      size_bytes: 60000,
      sha384: "ab".repeat(48),
      signature: "cd".repeat(64),
      requires_wp: "6.0",
      requires_php: "7.4",
      tested_wp: "7.1",
      changelog: "Fixes.",
      released_at: "2026-12-03T10:00:00Z",
      yanked_at: null,
      ...over,
    })
    assert.equal(compareVersions("1.0.10", "1.0.9"), 1)
    assert.equal(compareVersions("1.0.0", "1.0.0"), 0)
    assert.equal(compareVersions("1.2.0", "1.10.0"), -1)
    const rows = [
      row("1.0.0"),
      row("1.0.10"),
      row("1.0.9"),
      row("1.2.0", { yanked_at: "2026-12-04T00:00:00Z" }),
      row("1.1.0", { channel: "beta" }),
      row("2.0.0", { requires_php: "8.1", requires_wp: "6.6" }),
    ]
    assert.equal(pickRelease(rows)?.version, "2.0.0", "the newest, not the last published")
    assert.equal(pickRelease(rows, { php: "7.4", wp: "7.1.5" })?.version, "1.0.10")
    assert.equal(pickRelease(rows, { php: "8.3", wp: "6.5" })?.version, "1.0.10")
    assert.equal(pickRelease(rows, { php: "8.3", wp: "6.9-beta1" })?.version, "2.0.0")
    assert.equal(pickRelease(rows.slice(0, 5), { channel: "beta" })?.version, "1.1.0")
    assert.equal(pickRelease(rows.slice(0, 5))?.version, "1.0.10", "beta only on request")
    assert.equal(pickRelease([row("1.2.0", { yanked_at: "x" })]), null, "yanked is never offered")
    assert.equal(pickRelease([]), null)
    assert.deepEqual(Object.keys(releaseForPlugin(rows[0])).sort(), [
      "changelog",
      "released_at",
      "requires",
      "requires_php",
      "sha384",
      "signature",
      "tested",
      "version",
    ])
    assert.equal(cleanVersionParam("7.1.5"), "7.1.5")
    assert.equal(cleanVersionParam("6.9-beta1"), "6.9-beta1")
    assert.equal(cleanVersionParam("8.3<script>"), null)
    assert.equal(cleanVersionParam(null), null)
  })

  await group("AI suggestions: the checks every option passes", () => {
    const good = {
      title: "Pool Cleaning in Phoenix | Acme Pools",
      description:
        "Weekly pool cleaning in Phoenix by a local, licensed team. Clear water all summer, with no contracts. Ask for a free quote today.",
      why: "Leads with the service and the city.",
    }
    assert.ok(checkSuggestion(good, { keyword: "pool cleaning" }).ok)
    const quoted = checkSuggestion({ ...good, title: `"${good.title}"` })
    assert.ok(quoted.ok && quoted.suggestion.title === good.title, "wrapping quotes removed")
    assert.ok(!checkSuggestion({ ...good, title: "x".repeat(70) }).ok, "too long")
    assert.ok(!checkSuggestion({ ...good, title: "Pools" }).ok, "too short")
    assert.ok(!checkSuggestion({ ...good, description: "Short." }).ok)
    assert.ok(
      !checkSuggestion({ ...good, title: "%%title%% %%sep%% Acme Pools here" }).ok,
      "templates",
    )
    assert.ok(
      !checkSuggestion({ ...good, description: `${good.description.slice(0, 100)} www.acme.com` })
        .ok,
    )
    const stuffed = { ...good, title: "Pool cleaning and pool cleaning in Phoenix" }
    assert.ok(!checkSuggestion(stuffed, { keyword: "Pool Cleaning" }).ok, "keyword twice")
    assert.ok(checkSuggestion(stuffed).ok, "no keyword: no stuffing rule")
    assert.ok(!checkSuggestion({ title: 5, description: null }).ok)
    assert.equal(keywordCount("Pool cleaning, POOL  cleaning; poolcleaning", "pool cleaning"), 2)
    assert.equal(keywordCount("Plumber in St. Louis", "st. louis"), 1)
    assert.equal(checkSuggestions([good, good, { ...good, title: "x" }], { max: 3 }).length, 1)
  })

  await group("AI suggestions: page text and keyword choice", () => {
    const html =
      "<style>.a{}</style><h1>Pool&nbsp;care</h1><p>We clean pools &amp; spas.</p>[vc_row]<script>alert(1)</script><p>Call&#39;s welcome</p>"
    assert.equal(pageText(html), "Pool care. We clean pools & spas. Call's welcome.")
    assert.equal(pageText("one two three four", 2), "one two …")
    const kws = ["pool cleaning phoenix", "pool repair", "spa installation"]
    assert.equal(
      bestKeyword(kws, {
        title: "Pool Repair",
        url: "https://x.com/pool-repair/",
        text: "We fix pumps.",
      }),
      "pool repair",
    )
    assert.equal(
      bestKeyword(kws, { title: "About us", url: null, text: "Family run since 1990." }),
      null,
    )
  })

  await group("Google preview: cuts by width at a word, with an ellipsis", () => {
    const measure = (t: string) => t.length * 10
    assert.deepEqual(truncateToWidth("short title", 580, measure), {
      text: "short title",
      cut: false,
    })
    const long = "Pool cleaning and repair services for homes and businesses in Phoenix Arizona"
    const r = truncateToWidth(long, 300, measure)
    assert.ok(r.cut && r.text.endsWith(" …") && measure(r.text) <= 300, r.text)
    assert.ok(long.startsWith(r.text.slice(0, -2)), "cut at a word")
  })

  await group("Schema: LocalBusiness from the business profile", () => {
    const profile: BusinessProfile = {
      business_name: "Acme Pools",
      legal_name: "Acme Pools LLC",
      phone: "+1 602 555 0100",
      public_email: null,
      street: "1 Main St",
      city: "Phoenix",
      region: "AZ",
      postal_code: "85001",
      country_code: "US",
      service_area_business: false,
      service_areas: [],
      primary_category: "Pool cleaning service",
      services: ["Pool cleaning", "Pool repair"],
      hours: {
        mon: [{ open: "08:00", close: "17:00" }],
        tue: [{ open: "08:00", close: "17:00" }],
        sat: [{ open: "09:00", close: "24:00" }],
      },
      year_founded: 2010,
      description: "Pool care in Phoenix.",
    }
    const r = buildLocalBusiness(profile, {
      type: "HomeAndConstructionBusiness",
      homeUrl: "https://acme.example/",
      clientName: "Acme",
      sameAs: ["https://facebook.com/acme", "http://insecure.example", "https://facebook.com/acme"],
    })
    assert.ok(r.schema)
    const s = r.schema
    assert.equal(s["@type"], "HomeAndConstructionBusiness")
    assert.equal(s["@id"], "https://acme.example/#lmc-business")
    assert.equal(s.url, "https://acme.example/")
    assert.equal(s.legalName, "Acme Pools LLC")
    assert.deepEqual(s.address, {
      "@type": "PostalAddress",
      streetAddress: "1 Main St",
      addressLocality: "Phoenix",
      addressRegion: "AZ",
      postalCode: "85001",
      addressCountry: "US",
    })
    assert.deepEqual(s.sameAs, ["https://facebook.com/acme"])
    assert.equal(s.foundingDate, "2010")
    assert.equal((s.makesOffer as unknown[]).length, 2)
    assert.deepEqual(s.openingHoursSpecification, [
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday"], opens: "08:00", closes: "17:00" },
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Saturday"], opens: "09:00", closes: "23:59" },
    ])
    assert.deepEqual(r.gaps, [])
    assert.deepEqual(openingHours({ mon: [{ open: "8am", close: "17:00" }], xyz: [] }), [])

    // Service-area business: no street; service areas instead.
    const sab = buildLocalBusiness(
      { ...profile, service_area_business: true, street: null, service_areas: ["Phoenix", "Mesa"] },
      { type: "Plumber", homeUrl: "https://acme.example", clientName: "Acme" },
    )
    assert.ok(sab.schema && !("streetAddress" in (sab.schema.address as object)))
    assert.deepEqual(sab.schema.areaServed, ["Phoenix", "Mesa"])

    // Required gaps → no schema; the client name stands in for a missing business name.
    const empty = buildLocalBusiness(null, { type: "LocalBusiness", homeUrl: "https://a.example", clientName: "Acme" })
    assert.equal(empty.schema, null)
    assert.deepEqual(
      empty.gaps.filter((g) => g.required).map((g) => g.field),
      ["street", "city"],
    )
    const bad = buildLocalBusiness(profile, { type: "Spaceship", homeUrl: "https://a.example", clientName: "Acme" })
    assert.equal(bad.schema?.["@type"], "LocalBusiness")
  })

  await group("Schema: business type from the category", () => {
    assert.equal(guessBusinessType("Emergency plumber"), "Plumber")
    assert.equal(guessBusinessType("HVAC contractor"), "HVACBusiness")
    assert.equal(guessBusinessType("Pool cleaning service"), "HomeAndConstructionBusiness")
    assert.equal(guessBusinessType("Dental clinic"), "Dentist")
    assert.equal(guessBusinessType(null), "LocalBusiness")
    assert.ok(isBusinessType("Attorney") && !isBusinessType("Thing") && !isBusinessType(null))
  })

  await group("Schema: finding business schema another plugin prints", () => {
    const yoast = `<script type="application/ld+json" class="yoast-schema-graph">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"x"},{"@type":"Organization","name":"Acme","logo":{}}]}</script>`
    assert.deepEqual(findBusinessSchema(yoast), { types: [], provider: null }, "an organization without an address isn't a business listing")
    const local = `<script type='application/ld+json' class='rank-math-schema'>{"@graph":[{"@type":["LocalBusiness","Plumber"],"name":"Acme"}]}</script>`
    assert.deepEqual(findBusinessSchema(local), { types: ["LocalBusiness", "Plumber"], provider: "Rank Math" })
    const org = `<script type="application/ld+json">{"@type":"Organization","address":{"@type":"PostalAddress"}}</script>`
    assert.deepEqual(findBusinessSchema(org), { types: ["Organization"], provider: null })
    const ours = `<script type="application/ld+json" class="lmc-schema">{"@type":"Plumber"}</script><script type="application/ld+json">{broken</script>`
    assert.deepEqual(findBusinessSchema(ours), { types: [], provider: null })
  })

  console.log(`${n} groups pass`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
