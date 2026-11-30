#!/usr/bin/env node
// Runs the official Plugin Check (PCP) against the plugin inside WordPress Playground.
// Fails on any error or warning that isn't in ACCEPTED (each with its reason).
//
//   node wordpress-plugin/bin/pcp.mjs            PHP 8.3, latest WordPress
//   node wordpress-plugin/bin/pcp.mjs 8.5:latest another php:wp pair

import { join } from "node:path"
import { ROOT, runWpCli } from "./playground.mjs"

// Findings that are deliberate for a private, self-hosted plugin.
const ACCEPTED = {
  plugin_updater_detected:
    "not on WordPress.org: the Update URI header and our own signed updater are how a private plugin updates (docs/plans/wp-connector/10-releases-updates.md)",
  "PluginCheck.CodeAnalysis.DiscouragedFunctions.load_plugin_textdomainFound":
    "only WordPress.org plugins get translations loaded automatically; a self-hosted plugin loads its own",
}

const [php = "8.3", wp = "latest"] = (process.argv[2] || "").split(":").filter(Boolean)

const r = await runWpCli({
  php,
  wp,
  blueprint: join(ROOT, "blueprints", "pcp.json"),
  mounts: [
    [join(ROOT, "leadmaker-connector"), "/wordpress/wp-content/plugins/leadmaker-connector"],
  ],
  command: [
    "plugin",
    "check",
    "leadmaker-connector",
    "--format=json",
    "--include-low-severity-errors",
    "--include-low-severity-warnings",
  ],
})

if (!r.ran) {
  console.error(`✖ Plugin Check did not run (exit ${r.code}):\n${r.out.slice(-4000)}`)
  process.exit(1)
}

const findings = []
let file = ""
for (const line of r.body.split(/\r?\n/)) {
  const f = line.match(/^FILE:\s*(.+)$/)
  if (f) {
    file = f[1].trim()
    continue
  }
  if (line.trim().startsWith("[")) {
    try {
      for (const item of JSON.parse(line)) findings.push({ file, ...item })
    } catch {
      /* not JSON */
    }
  }
}

if (!findings.length && !/No errors found/i.test(r.body)) console.log(r.body)

const accepted = findings.filter((x) => ACCEPTED[x.code])
const open = findings.filter((x) => !ACCEPTED[x.code])
const errors = open.filter((x) => x.type === "ERROR")
const warnings = open.filter((x) => x.type !== "ERROR")
const clean = (m) =>
  String(m)
    .replace(/<[^>]+>/g, "")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")

for (const x of [...errors, ...warnings])
  console.log(
    `${x.type === "ERROR" ? "✖" : "!"} ${x.file}:${x.line} [${x.code}] ${clean(x.message)}`,
  )
for (const x of accepted)
  console.log(
    `· accepted ${String(x.type).toLowerCase()} ${x.file}:${x.line} [${x.code}]: ${ACCEPTED[x.code]}`,
  )
console.log(
  `\nPlugin Check (PHP ${php}, WP ${wp}): ${errors.length} error(s), ${warnings.length} warning(s), ${accepted.length} accepted by design`,
)
process.exit(errors.length || warnings.length ? 1 : 0)
