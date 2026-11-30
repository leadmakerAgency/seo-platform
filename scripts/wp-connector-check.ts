import assert from "node:assert/strict"

import { callSite, transportUrl, type SiteTarget } from "../src/lib/wp-connector/client"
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
  const fake = (handler: (url: string) => { status: number; body: string }) => {
    const calls: Call[] = []
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} })
      const r = handler(String(url))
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

  console.log(`${n} groups pass`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
