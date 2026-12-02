#!/usr/bin/env node
// Runs tests/seo-plugins.php against each real SEO plugin, installed from wordpress.org into a
// fresh WordPress Playground (one run per plugin), plus "none" (our own tags).
//
//   node wordpress-plugin/bin/test-seo.mjs                 every plugin, PHP 8.3 · WP latest
//   node wordpress-plugin/bin/test-seo.mjs yoast aioseo    some of them
//   LMC_SEO_PHP=7.4 LMC_SEO_WP=6.4 node wordpress-plugin/bin/test-seo.mjs

import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { ROOT, runPhp } from "./playground.mjs"

// Our slug → the wordpress.org plugin.
const PLUGINS = {
  yoast: "wordpress-seo",
  rankmath: "seo-by-rank-math",
  aioseo: "all-in-one-seo-pack",
  seopress: "wp-seopress",
  tsf: "autodescription",
  none: null,
}

function blueprint(dir, slug) {
  // Production, like a client's site: Yoast only stores its indexables on production sites.
  const steps = [{ step: "defineWpConfigConsts", consts: { WP_ENVIRONMENT_TYPE: "production" } }]
  if (PLUGINS[slug]) {
    steps.push({
      step: "installPlugin",
      pluginData: { resource: "wordpress.org/plugins", slug: PLUGINS[slug] },
      options: { activate: true },
    })
  }
  // Rank Math prints nothing until its setup wizard is done or skipped (as on every live site).
  if (slug === "rankmath") {
    steps.push({ step: "setSiteOptions", options: { rank_math_registration_skip: "1" } })
  }
  const file = join(dir, `seo-${slug}.json`)
  writeFileSync(file, JSON.stringify({ steps }, null, 2))
  return file
}

async function runOne(dir, slug, php, wp, render) {
  const r = await runPhp({
    php,
    wp,
    blueprint: blueprint(dir, slug),
    mounts: [
      [join(ROOT, "leadmaker-connector"), "/wordpress/wp-content/plugins/leadmaker-connector"],
      [join(ROOT, "tests"), "/lmc-tests"],
    ],
    defines: [
      ["LMC_TEST_SEO", slug],
      ["LMC_TEST_RENDER", render],
    ],
    script: "/lmc-tests/seo-plugins.php",
  })
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith("LMC_RESULT "))
  let result = null
  try {
    result = line ? JSON.parse(line.slice(11)) : null
  } catch {
    result = null
  }
  return { slug: `${slug} (${render})`, result, out: r.out, seconds: r.seconds, code: r.code }
}

async function main() {
  const php = process.env.LMC_SEO_PHP || "8.3"
  const wp = process.env.LMC_SEO_WP || "latest"
  const slugs = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PLUGINS)
  const unknown = slugs.filter((s) => !(s in PLUGINS))
  if (unknown.length) throw new Error(`Unknown SEO plugin: ${unknown.join(", ")}`)
  const dir = mkdtempSync(join(tmpdir(), "lmc-seo-"))
  const jobs = Math.max(1, Number(process.env.LMC_TEST_JOBS) || 3)
  // Each plugin twice: the full run renders an indexed page, the second a noindexed one.
  const queue = slugs.flatMap((s) => [
    [s, "indexed"],
    [s, "hidden"],
  ])
  const results = []
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      while (queue.length) {
        const [slug, render] = queue.shift()
        let r = await runOne(dir, slug, php, wp, render)
        for (
          let i = 0;
          i < 2 && !r.result && /\.zip\.partial|ENOENT|ECONNRESET|ETIMEDOUT/.test(r.out);
          i++
        ) {
          r = await runOne(dir, slug, php, wp, render)
        }
        results.push(r)
        const res = r.result
        const label = `${r.slug}${res?.seo ? ` ${res.seo}` : ""} · PHP ${php} · WP ${res?.wp ?? wp}`
        if (res && res.failed.length === 0 && res.notices.length === 0) {
          console.log(`✔ ${label}: ${res.passed} checks passed in ${r.seconds}s`)
        } else if (res) {
          console.log(`✖ ${label}: ${res.failed.length} failed`)
          for (const [name, , detail] of res.failed)
            console.log(`    - ${name}${detail ? `: ${detail.slice(0, 700)}` : ""}`)
          if (res.notices.length) console.log(`    notices:\n      ${res.notices.join("\n      ")}`)
        } else {
          console.log(
            `✖ ${label}: no result (exit ${r.code})\n${r.out.split(/\r?\n/).slice(-25).join("\n")}`,
          )
        }
      }
    }),
  )
  const bad = results.filter((r) => !r.result || r.result.failed.length || r.result.notices.length)
  console.log(
    bad.length
      ? `\n${bad.length} of ${results.length} runs failed.`
      : `\nAll ${results.length} runs passed (${slugs.length} SEO plugins × 2).`,
  )
  process.exit(bad.length ? 1 : 0)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
