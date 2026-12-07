#!/usr/bin/env node
// Builds the zip, then runs tests/smoke.php inside WordPress Playground for each
// WordPress × PHP combination. No local PHP, MySQL or Docker needed (Node 20.18+).
//
//   node wordpress-plugin/bin/test.mjs              the default matrix (11 pairs, every push)
//   node wordpress-plugin/bin/test.mjs --full       the full matrix (docs/plans/wp-connector/11-testing-qa.md)
//   node wordpress-plugin/bin/test.mjs 8.3:latest   one or more php:wp pairs
//   LMC_TEST_JOBS=2 node wordpress-plugin/bin/test.mjs

import { fileURLToPath } from "node:url"
import { build } from "./build.mjs"
import { ROOT, runPhp } from "./playground.mjs"

// php:wp. Old WordPress only with the PHP versions it supports.
const DEFAULT_MATRIX = [
  "7.4:6.0",
  "8.0:6.0",
  "7.4:6.4",
  "8.0:6.4",
  "8.3:6.4",
  "7.4:6.8",
  "8.3:6.8",
  "7.4:latest",
  "8.0:latest",
  "8.3:latest",
  "8.5:latest",
]

// The table in docs/plans/wp-connector/11-testing-qa.md: every supported PHP with the WordPress
// versions that run on it, plus WordPress nightly on current PHP.
const FULL_MATRIX = [
  ...["6.0", "6.4", "6.8", "7.0", "latest"].map((wp) => `7.4:${wp}`),
  ...["6.0", "6.4", "6.8", "7.0", "latest"].map((wp) => `8.0:${wp}`),
  ...["6.8", "7.0", "latest"].map((wp) => `8.1:${wp}`),
  ...["6.8", "7.0", "latest"].map((wp) => `8.2:${wp}`),
  ...["6.0", "6.4", "6.8", "7.0", "latest", "nightly"].map((wp) => `8.3:${wp}`),
  ...["7.0", "latest", "nightly"].map((wp) => `8.4:${wp}`),
  ...["7.0", "latest", "nightly"].map((wp) => `8.5:${wp}`),
]

async function runOne(php, wp, zipName) {
  const r = await runPhp({
    php,
    wp,
    mounts: [[ROOT, "/lmc"]],
    defines: [["LMC_TEST_ZIP", `/lmc/dist/${zipName}`]],
    script: "/lmc/tests/smoke.php",
  })
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith("LMC_RESULT "))
  let result = null
  try {
    result = line ? JSON.parse(line.slice(11)) : null
  } catch {
    result = null
  }
  return { php, wp, code: r.code, result, out: r.out, seconds: r.seconds }
}

async function main() {
  const built = build()
  const zipName = built.out.split(/[\\/]/).pop()
  console.log(`Built ${zipName} (${built.files} files). Running Playground…`)

  const argv = process.argv.slice(2)
  const full = argv.includes("--full")
  const named = argv.filter((a) => a !== "--full")
  const pairs = (named.length ? named : full ? FULL_MATRIX : DEFAULT_MATRIX).map((p) => p.split(":"))
  const jobs = Math.max(1, Number(process.env.LMC_TEST_JOBS) || 3)
  const results = []
  const queue = [...pairs]
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      while (queue.length) {
        const [php, wp] = queue.shift()
        let r = await runOne(php, wp, zipName)
        // Parallel runs can race on Playground's WordPress download cache; retry those.
        for (
          let i = 0;
          i < 2 && !r.result && /\.zip\.partial|ENOENT|ECONNRESET|ETIMEDOUT/.test(r.out);
          i++
        ) {
          r = await runOne(php, wp, zipName)
        }
        results.push(r)
        const res = r.result
        const ok = res && res.failed.length === 0
        const label = `PHP ${php} · WP ${wp}${res ? ` (${res.wp}, ${res.php})` : ""}`
        if (ok) {
          console.log(`✔ ${label}: ${res.passed} checks passed in ${r.seconds}s`)
        } else if (res) {
          console.log(`✖ ${label}: ${res.failed.length} failed`)
          for (const [name, , detail] of res.failed)
            console.log(`    - ${name}${detail ? `: ${detail}` : ""}`)
          if (res.notices.length) console.log(`    notices:\n      ${res.notices.join("\n      ")}`)
        } else {
          console.log(
            `✖ ${label}: no result (exit ${r.code})\n${r.out.split(/\r?\n/).slice(-25).join("\n")}`,
          )
        }
      }
    }),
  )

  const bad = results.filter((r) => !r.result || r.result.failed.length)
  console.log(
    bad.length
      ? `\n${bad.length} of ${results.length} combinations failed.`
      : `\nAll ${results.length} combinations passed.`,
  )
  process.exit(bad.length ? 1 : 0)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
