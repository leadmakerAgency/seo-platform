#!/usr/bin/env node
// Compatibility over real HTTP (docs/plans/wp-connector/11-testing-qa.md, "Plugin combinations").
// For each plugin a client's site may run next to ours, starts a WordPress Playground server with
// that plugin (from wordpress.org) and LeadMaker Connector, then talks to it the way Shockwave does:
// signed requests over the three transports, then the pages a visitor gets.
//
//   node wordpress-plugin/bin/test-compat.mjs                  every plugin, PHP 8.3 · WP latest
//   node wordpress-plugin/bin/test-compat.mjs wordfence none   some of them
//   LMC_COMPAT_PHP=7.4 LMC_COMPAT_WP=6.4 LMC_TEST_JOBS=2 LMC_COMPAT_PORT=9600 node wordpress-plugin/bin/test-compat.mjs
//
// Per plugin it checks:
//   - the home page and a post load (no error page);
//   - a signed ping over REST, ?rest_route= and admin-ajax (at least one must answer: that's what
//     the fallbacks are for; which ones are blocked is reported);
//   - site.info names the plugin (cache, security, page builder);
//   - an SEO edit, a redirect, the business schema and a published post show to visitors, each
//     after the page was loaded once (so a page cache that isn't purged would show the old page);
//   - nothing from our plugin in the PHP error log (WP_DEBUG on, E_ALL);
//   - no database queries from our plugin while pages are served.

import { spawn, execSync } from "node:child_process"
import { createHash, createHmac, randomBytes } from "node:crypto"
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PLAYGROUND, RETRYABLE, ROOT } from "./playground.mjs"

const SECRET = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
const CONN = "11111111-2222-3333-4444-555555555555"
const RPC_PATH = "/lmc/v1/rpc"

/**
 * Our slug → the wordpress.org plugin and what site.info should report for it.
 * Commercial ones (WP Rocket, Divi, WPBakery, Bricks) are manual (see the doc).
 */
export const TARGETS = {
  none: { plugin: null },
  // Page builders
  elementor: { plugin: "elementor", builder: "elementor" },
  beaver: { plugin: "beaver-builder-lite-version", builder: "beaver" },
  // Page caches
  litespeed: { plugin: "litespeed-cache", cache: "litespeed-cache" },
  w3tc: { plugin: "w3-total-cache", cache: "w3-total-cache" },
  supercache: { plugin: "wp-super-cache", cache: "wp-super-cache" },
  sgoptimizer: { plugin: "sg-cachepress", cache: "sg-cachepress" },
  fastestcache: { plugin: "wp-fastest-cache", cache: "wp-fastest-cache" },
  // Security
  wordfence: { plugin: "wordfence", security: "wordfence" },
  solid: { plugin: "better-wp-security", security: "better-wp-security" },
  aios: { plugin: "all-in-one-wp-security-and-firewall", security: "all-in-one-wp-security-and-firewall" },
  sucuri: { plugin: "sucuri-scanner", security: "sucuri-scanner" },
  disablerest: { plugin: "disable-json-api", security: "disable-json-api" },
  // Others
  woocommerce: { plugin: "woocommerce" },
  polylang: { plugin: "polylang" },
  // Multisite isn't here: Playground runs a network only on port 80 (manual, see the doc).
}

// Logs our plugin's queries on every page a visitor gets, and keeps test requests off the real
// LeadMaker (the API base points at a closed port anyway).
const PROBE = `<?php
add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
	return false !== strpos( (string) $url, 'leadmaker.agency' ) ? new WP_Error( 'lmc_test', 'Blocked in tests.' ) : $pre;
}, 1, 3 );
add_action( 'shutdown', function () {
	if ( empty( $_SERVER['REQUEST_URI'] ) || is_admin() || wp_doing_ajax() || wp_doing_cron() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) || isset( $_GET['rest_route'] ) ) {
		return;
	}
	global $wpdb;
	$ours = array();
	foreach ( (array) $wpdb->queries as $row ) {
		if ( false !== strpos( (string) $row[2], 'LeadMaker\\\\Connector' ) ) {
			$ours[] = $row[0];
		}
	}
	file_put_contents( '/lmc-out/queries.log', json_encode( array( 'uri' => $_SERVER['REQUEST_URI'], 'status' => http_response_code(), 'ours' => $ours, 'total' => count( (array) $wpdb->queries ) ) ) . "\\n", FILE_APPEND );
}, PHP_INT_MAX );
`

const CONNECT = `<?php
require '/wordpress/wp-load.php';
global $wp_rewrite;
$wp_rewrite->set_permalink_structure( '/%postname%/' );
flush_rewrite_rules();
LeadMaker\\Connector\\Settings::save_connection( array( 'connection_id' => '${CONN}', 'client_name' => 'Compat test', 'connected_at' => time(), 'user_id' => 1 ), '${SECRET}' );
`

function blueprint(dir, slug) {
  const t = TARGETS[slug]
  const steps = [
    {
      step: "defineWpConfigConsts",
      consts: {
        WP_ENVIRONMENT_TYPE: "local",
        LEADMAKER_CONNECTOR_API_BASE: "http://127.0.0.1:9",
        WP_DEBUG: true,
        WP_DEBUG_LOG: "/lmc-out/debug.log",
        WP_DEBUG_DISPLAY: false,
        SAVEQUERIES: true,
      },
    },
    { step: "writeFile", path: "/wordpress/wp-content/mu-plugins/lmc-probe.php", data: PROBE },
  ]
  if (t.plugin) {
    steps.push({
      step: "installPlugin",
      pluginData: { resource: "wordpress.org/plugins", slug: t.plugin },
      options: { activate: true },
    })
  }
  steps.push(
    { step: "activatePlugin", pluginPath: "leadmaker-connector/leadmaker-connector.php" },
    { step: "runPHP", code: CONNECT },
  )
  const file = join(dir, `compat-${slug}.json`)
  writeFileSync(file, JSON.stringify({ features: { networking: true }, steps }, null, 2))
  return file
}

const quote = (s) =>
  process.platform === "win32" ? `"${s}"` : `'${String(s).replace(/'/g, "'\\''")}'`

function startServer({ port, php, wp, blueprintFile, outDir }) {
  const args = [
    "-y",
    PLAYGROUND,
    "server",
    `--port=${port}`,
    `--site-url=http://127.0.0.1:${port}`,
    `--php=${php}`,
    `--wp=${wp}`,
    `--blueprint=${blueprintFile}`,
    "--mount-dir",
    join(ROOT, "leadmaker-connector"),
    "/wordpress/wp-content/plugins/leadmaker-connector",
    "--mount-dir",
    outDir,
    "/lmc-out",
  ]
  const child = spawn(["npx", ...args.map(quote)].join(" "), {
    shell: true,
    env: { ...process.env, MSYS_NO_PATHCONV: "1" },
  })
  let out = ""
  child.stdout.on("data", (d) => (out += d))
  child.stderr.on("data", (d) => (out += d))
  return { child, log: () => out }
}

function stopServer(child) {
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" })
    else process.kill(-child.pid)
  } catch {
    child.kill()
  }
}

async function fetchText(url, opts = {}) {
  const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60_000), ...opts })
  return { status: res.status, headers: res.headers, text: await res.text() }
}

async function waitReady(base, server, ms = 8 * 60_000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (server.child.exitCode !== null) return false
    // The server answers while the blueprint is still installing plugins; "Ready!" comes after.
    if (!/Ready!/.test(server.log())) {
      await new Promise((r) => setTimeout(r, 2000))
      continue
    }
    try {
      const r = await fetchText(`${base}/`)
      if (r.status === 200) return true
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  return false
}

function signed(body) {
  const ts = Math.floor(Date.now() / 1000)
  const nonce = randomBytes(16).toString("hex")
  const canonical = `POST\n${RPC_PATH}\n${ts}\n${nonce}\n${createHash("sha256").update(body, "utf8").digest("hex")}`
  return {
    "content-type": "application/json",
    "X-LMC-Connection": CONN,
    "X-LMC-Timestamp": String(ts),
    "X-LMC-Nonce": nonce,
    "X-LMC-Signature": createHmac("sha256", SECRET).update(canonical, "utf8").digest("hex"),
  }
}

const TRANSPORT_URL = {
  rest: (base) => `${base}/wp-json/lmc/v1/rpc`,
  rest_route: (base) => `${base}/?rest_route=${encodeURIComponent(RPC_PATH)}`,
  ajax: (base) => `${base}/wp-admin/admin-ajax.php?action=lmc_rpc`,
}

/** The plugin's {"ok":…} answer, also when other output surrounds it. */
function answer(text) {
  try {
    return JSON.parse(text.trim())
  } catch {
    const m = text.match(/\{"ok":(true|false)[\s\S]*\}/)
    try {
      return m ? JSON.parse(m[0]) : null
    } catch {
      return null
    }
  }
}

async function rpc(base, transport, op, args = {}) {
  const body = JSON.stringify({ op, args, request_id: randomBytes(4).toString("hex") })
  try {
    const r = await fetchText(TRANSPORT_URL[transport](base), { method: "POST", headers: signed(body), body })
    return { status: r.status, json: answer(r.text), text: r.text.slice(0, 300) }
  } catch (e) {
    return { status: 0, json: null, text: String(e) }
  }
}

async function runOne(slug, port, php, wp, dir) {
  const t = TARGETS[slug]
  const outDir = mkdtempSync(join(dir, `out-${slug}-`))
  const base = `http://127.0.0.1:${port}`
  const started = Date.now()
  const server = startServer({ port, php, wp, blueprintFile: blueprint(dir, slug), outDir })
  const checks = []
  const check = (name, ok, detail = "") => checks.push([name, !!ok, ok ? "" : String(detail).slice(0, 500)])
  const info = { out: outDir }
  try {
    if (!(await waitReady(base, server))) {
      check("WordPress starts with the plugin", false, server.log().split(/\r?\n/).slice(-15).join("\n"))
      return { slug, checks, info, seconds: Math.round((Date.now() - started) / 1000) }
    }
    check("WordPress starts with the plugin", true)

    // Transports. A clear answer from the plugin, even an error, means the path is open.
    const open = []
    for (const tr of Object.keys(TRANSPORT_URL)) {
      const r = await rpc(base, tr, "ping")
      if (r.json && r.json.ok === true) open.push(tr)
      else info[`blocked_${tr}`] = `${r.status} ${r.text.replace(/\s+/g, " ").slice(0, 160)}`
    }
    info.transports = open
    check("a signed ping gets through (at least one transport)", open.length > 0, JSON.stringify(info))
    if (slug === "none") check("all three transports work on a plain site", open.length === 3, JSON.stringify(info))
    if (!open.length) return { slug, checks, info, seconds: Math.round((Date.now() - started) / 1000) }
    const call = (op, args) => rpc(base, open[0], op, args)

    const site = (await call("site.info")).json
    const d = site?.data ?? {}
    check("site.info answers", site?.ok === true, JSON.stringify(site))
    if (t.cache) check(`site.info names the cache plugin (${t.cache})`, (d.cache_plugins ?? []).includes(t.cache), JSON.stringify(d.cache_plugins))
    if (t.security)
      check(`site.info names the security plugin (${t.security})`, (d.security_plugins ?? []).includes(t.security), JSON.stringify(d.security_plugins))
    if (t.builder) check(`site.info names the page builder (${t.builder})`, d.page_builder === t.builder, JSON.stringify(d.page_builder))

    const list = (await call("content.list", { per_page: 100 })).json
    const items = list?.data?.items ?? []
    check("content.list answers", list?.ok === true && items.length > 0, JSON.stringify(list).slice(0, 300))
    if (slug === "woocommerce")
      check("content.list leaves WooCommerce products out", items.every((i) => i.type === "post" || i.type === "page"), JSON.stringify(items.map((i) => i.type)))
    const hello = items.find((i) => i.type === "post")

    // Each change after a first visit, so a page cache that isn't purged shows the old page.
    if (hello?.url) {
      const before = await fetchText(hello.url)
      check("a post loads for visitors", before.status === 200, before.status)
      const title = "LMC compat title 7731"
      const up = (await call("seo.update", { id: hello.id, fields: { title, description: "LMC compat description." } })).json
      check("seo.update answers", up?.ok === true, JSON.stringify(up))
      info.purged = up?.data?.purged
      const after = await fetchText(hello.url)
      check("visitors see the new SEO title", after.text.includes(title), `${hello.url} ${after.status} ${(after.text.match(/<title[^>]*>[^<]*<\/title>/) ?? ["no <title>"])[0]}`)
    } else check("content.list has a post", false, JSON.stringify(items).slice(0, 300))

    const red = (await call("redirects.create", { source: "/lmc-compat-old", target: "/", code: 301 })).json
    check("redirects.create answers", red?.ok === true, JSON.stringify(red))
    const hop = await fetchText(`${base}/lmc-compat-old`)
    check("the redirect works for visitors", hop.status === 301 && /^(http:\/\/127\.0\.0\.1:\d+)?\/?$/.test(hop.headers.get("location") ?? ""), `${hop.status} ${hop.headers.get("location")}`)

    await fetchText(`${base}/`)
    const schema = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "LMC Compat Pools",
      address: { "@type": "PostalAddress", streetAddress: "1 Test St", addressLocality: "Phoenix" },
    }
    const set = (await call("schema.set", { json: schema, where: "front" })).json
    check("schema.set answers", set?.ok === true, JSON.stringify(set))
    const home = await fetchText(`${base}/`)
    check("the business schema is on the home page", home.text.includes('class="lmc-schema"') && home.text.includes("LMC Compat Pools"), home.status)

    const pub = (
      await call("post.publish", {
        lmc_article_id: "00000000-0000-4000-8000-00000000c0de",
        title: "LMC compat article",
        content_html: "<p>Clear water all summer.</p>",
      })
    ).json
    check("post.publish answers", pub?.ok === true && pub.data?.url, JSON.stringify(pub))
    if (pub?.data?.url) {
      const page = await fetchText(pub.data.url)
      check("the published post is live", page.status === 200 && page.text.includes("Clear water all summer."), page.status)
    }

    // What a visitor's page costs: nothing from us in the database.
    const qlog = join(outDir, "queries.log")
    const rows = existsSync(qlog)
      ? readFileSync(qlog, "utf8").trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
      : []
    // A followed redirect counts its visit (one UPDATE); that answer is a redirect, not a page.
    const ours = rows.filter((r) => r.ours.length && !(r.status >= 300 && r.status < 400) && r.status !== 410)
    check("pages were measured", rows.length > 0)
    check("no database queries from our plugin on pages", ours.length === 0, JSON.stringify(ours.map((r) => ({ uri: r.uri, q: r.ours }))))

    const dlog = join(outDir, "debug.log")
    const lines = existsSync(dlog) ? readFileSync(dlog, "utf8").split(/\r?\n/) : []
    const mine = lines.filter((l) => /plugins[\\/]leadmaker-connector[\\/]/.test(l))
    check("no PHP notices from our plugin", mine.length === 0, mine.slice(0, 5).join("\n"))
    info.other_notices = lines.filter((l) => /PHP (Warning|Notice|Deprecated|Fatal)/.test(l)).length - mine.length
  } catch (e) {
    check("the run finished", false, e?.stack ?? String(e))
  } finally {
    writeFileSync(join(outDir, "server.log"), server.log())
    stopServer(server.child)
  }
  return { slug, checks, info, seconds: Math.round((Date.now() - started) / 1000) }
}

async function main() {
  const php = process.env.LMC_COMPAT_PHP || "8.3"
  const wp = process.env.LMC_COMPAT_WP || "latest"
  const slugs = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(TARGETS)
  const unknown = slugs.filter((s) => !(s in TARGETS))
  if (unknown.length) throw new Error(`Unknown target: ${unknown.join(", ")}`)
  const dir = mkdtempSync(join(tmpdir(), "lmc-compat-"))
  const jobs = Math.max(1, Number(process.env.LMC_TEST_JOBS) || 3)
  const queue = [...slugs]
  const results = []
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async (_, w) => {
      while (queue.length) {
        const slug = queue.shift()
        const port = (Number(process.env.LMC_COMPAT_PORT) || 9500) + w
        let r = await runOne(slug, port, php, wp, dir)
        // A server that didn't start for Playground's own reasons (see RETRYABLE) gets one more try.
        if (r.checks.length === 1 && !r.checks[0][1] && RETRYABLE.test(r.checks[0][2]))
          r = await runOne(slug, port, php, wp, dir)
        results.push(r)
        const failed = r.checks.filter((c) => !c[1])
        const t = r.info.transports ? ` · transports: ${r.info.transports.join(", ") || "none"}` : ""
        const purged = r.info.purged?.length ? ` · purged: ${r.info.purged.join(", ")}` : ""
        if (!failed.length) console.log(`✔ ${slug}: ${r.checks.length} checks passed in ${r.seconds}s${t}${purged}`)
        else {
          console.log(`✖ ${slug}: ${failed.length} of ${r.checks.length} failed${t}`)
          for (const [name, , detail] of failed) console.log(`    - ${name}${detail ? `: ${detail}` : ""}`)
        }
        if (failed.length) console.log(`    · logs: ${r.info.out}`)
        if (process.env.LMC_COMPAT_VERBOSE) for (const [name, ok] of r.checks) console.log(`    ${ok ? "✔" : "✖"} ${name}`)
        for (const [k, v] of Object.entries(r.info))
          if (k.startsWith("blocked_")) console.log(`    · ${k.slice(8)} blocked: ${v}`)
      }
    }),
  )
  const bad = results.filter((r) => r.checks.some((c) => !c[1]))
  console.log(
    bad.length
      ? `\n${bad.length} of ${results.length} plugins failed (PHP ${php} · WP ${wp}).`
      : `\nAll ${results.length} plugin combinations passed (PHP ${php} · WP ${wp}).`,
  )
  process.exit(bad.length ? 1 : 0)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
