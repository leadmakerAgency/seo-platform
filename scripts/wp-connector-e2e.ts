import { randomBytes } from "node:crypto"
import { createServer } from "node:http"

import { callSite, TRANSPORTS, type SiteTarget } from "../src/lib/wp-connector/client"
import { EVENTS_PATH, verifySigned } from "../src/lib/wp-connector/sign"
import { normalizeCode } from "../src/lib/wp-connector/site"

/**
 * End-to-end check of the plugin ↔ Shockwave protocol against a real WordPress (Playground),
 * without the database: a stand-in for /api/wp/connect/preview, /api/wp/connect and
 * /api/wp/events built on the real signing and client code. After a connect it pings the site
 * through each transport, like Shockwave's first check. Logs every step as JSON lines.
 *
 *   npx tsx scripts/wp-connector-e2e.ts            (listens on http://localhost:3999)
 *   then a Playground site with LEADMAKER_CONNECTOR_API_BASE=http://localhost:3999 and
 *   WP_ENVIRONMENT_TYPE=local (see docs/plans/wp-connector/11-testing-qa.md).
 */

const PORT = Number(process.env.E2E_PORT ?? 3999)
const CODE = normalizeCode(process.env.E2E_CODE ?? "LMC-E2E0-TEST")!
const log = (event: string, detail: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...detail }))

let site: (SiteTarget & { secret: string }) | null = null

// Playground's --login answers a cookie-less request with a 302 to itself (a real site doesn't).
// This test-only cookie tells it the auto-login already happened, so REST requests reach WordPress.
const fetcher = ((url: string | URL | Request, init: RequestInit = {}) =>
  fetch(url, {
    ...init,
    headers: {
      ...(init.headers as Record<string, string>),
      cookie: "playground_auto_login_already_happened=1",
    },
  })) as typeof fetch

async function pingAll() {
  if (!site) return
  for (const t of TRANSPORTS) {
    const r = await callSite(
      site,
      site.secret,
      "ping",
      {},
      { allowLocal: true, only: t, timeoutMs: 20_000, fetcher },
    )
    log("ping", {
      transport: t,
      ok: r.ok,
      ...(r.ok ? { plugin: r.pluginVersion, data: r.data } : { code: r.code, message: r.message }),
    })
  }
  const auto = await callSite(site, site.secret, "ping", {}, { allowLocal: true, fetcher })
  log("ping.auto", { ok: auto.ok, transport: auto.transport })
  const bad = await callSite(
    site,
    "f".repeat(64),
    "ping",
    {},
    { allowLocal: true, only: "rest", fetcher },
  )
  log("ping.wrong_secret", { ok: bad.ok, code: bad.ok ? null : bad.code })
  const unknown = await callSite(
    site,
    site.secret,
    "options.update",
    { name: "siteurl" },
    { allowLocal: true, fetcher },
  )
  log("op.unknown", { ok: unknown.ok, code: unknown.ok ? null : unknown.code })
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`)
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const body = Buffer.concat(chunks).toString("utf8")
  const json = (status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" })
    res.end(JSON.stringify(data))
  }

  // Test controls: run the pings again, or ask the site to disconnect (as Shockwave's Disconnect does).
  if (req.method === "GET" && url.pathname === "/again") {
    void pingAll()
    return json(200, { ok: true })
  }
  if (req.method === "GET" && url.pathname === "/disconnect" && site) {
    const r = await callSite(
      site,
      site.secret,
      "connection.disconnect",
      {},
      { allowLocal: true, fetcher },
    )
    log("disconnect", { ok: r.ok, transport: r.transport, ...(r.ok ? {} : { code: r.code }) })
    return json(200, { ok: r.ok })
  }

  if (req.method === "GET" && url.pathname === "/api/wp/connect/preview") {
    const ok = normalizeCode(url.searchParams.get("code")) === CODE
    log("preview", { ok })
    return ok
      ? json(200, { ok: true, client_name: "E2E Client", site: "127.0.0.1:9400" })
      : json(404, { ok: false, reason: "invalid", message: "That code isn't valid." })
  }

  if (req.method === "POST" && url.pathname === "/api/wp/connect") {
    const facts = JSON.parse(body) as Record<string, unknown>
    if (normalizeCode(facts.code) !== CODE) {
      log("connect.refused", { code: facts.code })
      return json(404, { ok: false, reason: "invalid", message: "That code isn't valid." })
    }
    const secret = randomBytes(32).toString("hex")
    site = {
      id: "11111111-2222-3333-4444-555555555555",
      homeUrl: String(facts.home_url),
      siteUrl: String(facts.site_url),
      restUrl: String(facts.rest_url),
      ajaxUrl: String(facts.ajax_url),
      transport: null,
      secret,
    }
    const { code: _c, ...shown } = facts
    void _c
    log("connect", { facts: shown, has_email: body.includes("@") })
    json(200, { ok: true, connection_id: site.id, secret, client_name: "E2E Client" })
    setTimeout(() => void pingAll(), 3000)
    return
  }

  if (req.method === "POST" && url.pathname === EVENTS_PATH) {
    const v = site
      ? verifySigned({
          secret: site.secret,
          method: "POST",
          path: EVENTS_PATH,
          body,
          timestamp: req.headers["x-lmc-timestamp"] as string,
          nonce: req.headers["x-lmc-nonce"] as string,
          signature: req.headers["x-lmc-signature"] as string,
        })
      : { ok: false as const, reason: "missing" as const }
    const event = (() => {
      try {
        return (JSON.parse(body) as { event?: string }).event
      } catch {
        return null
      }
    })()
    log("event", { event, signature_ok: v.ok, connection: req.headers["x-lmc-connection"] })
    if (v.ok && (event === "activated" || event === "scopes_changed"))
      setTimeout(() => void pingAll(), 3000)
    return v.ok ? json(200, { ok: true }) : json(401, { ok: false })
  }

  json(404, { ok: false })
})

server.listen(PORT, () => log("listening", { port: PORT, code: CODE }))
