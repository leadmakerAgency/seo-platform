#!/usr/bin/env node
// Runs tests/update.php in WordPress Playground: the signed-update path, end to end, with
// WordPress's own upgrader (docs/plans/wp-connector/10-releases-updates.md).
//
//   node wordpress-plugin/bin/test-update.mjs              oldest and newest PHP and WordPress
//   node wordpress-plugin/bin/test-update.mjs 8.3:latest   one or more php:wp pairs
//
// Builds the current version (installed first), the same code as version 9.9.9 (the update) and
// a changed copy of it, and signs them with a throwaway key made for this run. The test site
// runs as "local", where the plugin accepts that key next to the real one. The real signing
// key is never used here.

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { build } from "./build.mjs"
import { ROOT, runPhp } from "./playground.mjs"
import { newKeyPair, signRelease } from "./sign.mjs"

const NEXT = "9.9.9"
const DEFAULT_MATRIX = ["7.4:6.0", "8.0:6.4", "8.3:latest", "8.5:latest"]

function fixtures() {
  const dir = join(ROOT, "dist", "update-test")
  mkdirSync(dir, { recursive: true })
  const current = build()
  const next = build({ version: NEXT, name: "update-test/next.zip" })
  const tampered = build({
    version: NEXT,
    name: "update-test/tampered.zip",
    extra: [{ name: "evil.php", data: Buffer.from("<?php // not from LeadMaker\n") }],
  })
  const key = newKeyPair()
  const other = newKeyPair()
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify(
      {
        version: NEXT,
        older_version: "9.9.8",
        public_key: key.publicKey,
        sha384: next.sha384,
        signature: signRelease(key.seed, NEXT, next.sha384),
        other_key_signature: signRelease(other.seed, NEXT, next.sha384),
        tampered_sha384: tampered.sha384,
      },
      null,
      2,
    ),
  )
  return { zipName: current.out.split(/[\\/]/).pop(), publicKey: key.publicKey }
}

async function runOne(php, wp, f) {
  const r = await runPhp({
    php,
    wp,
    mounts: [[ROOT, "/lmc"]],
    defines: [
      ["LMC_TEST_ZIP", `/lmc/dist/${f.zipName}`],
      ["LMC_UPDATE_DIR", "/lmc/dist/update-test"],
      ["WP_ENVIRONMENT_TYPE", "local"],
      ["LEADMAKER_CONNECTOR_TEST_PUBLIC_KEY", f.publicKey],
    ],
    script: "/lmc/tests/update.php",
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
  const f = fixtures()
  const pairs = (process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_MATRIX).map((p) =>
    p.split(":"),
  )
  const jobs = Math.max(1, Number(process.env.LMC_TEST_JOBS) || 3)
  const queue = [...pairs]
  const results = []
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      while (queue.length) {
        const [php, wp] = queue.shift()
        let r = await runOne(php, wp, f)
        for (
          let i = 0;
          i < 2 && !r.result && /\.zip\.partial|ENOENT|ECONNRESET|ETIMEDOUT/.test(r.out);
          i++
        ) {
          r = await runOne(php, wp, f)
        }
        results.push(r)
        const res = r.result
        const label = `PHP ${php} · WP ${wp}${res ? ` (${res.wp}, ${res.php}, ${res.sodium})` : ""}`
        if (res && res.failed.length === 0) {
          console.log(`✔ ${label}: ${res.passed} update checks passed in ${r.seconds}s`)
        } else if (res) {
          console.log(`✖ ${label}: ${res.failed.length} failed`)
          for (const [name, , detail] of res.failed)
            console.log(`    - ${name}${detail ? `: ${String(detail).slice(0, 900)}` : ""}`)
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
