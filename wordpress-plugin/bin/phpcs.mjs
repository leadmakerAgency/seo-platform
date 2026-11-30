#!/usr/bin/env node
// PHPCS with the WordPress Coding Standards (phpcs-wpcs.xml), inside Playground.
// Uses the PHPCS + WPCS bundled with Plugin Check, so no local PHP or Composer.
// With Composer available, `vendor/bin/phpcs` (phpcs.xml.dist) also checks PHP 7.4 compatibility.
//
//   node wordpress-plugin/bin/phpcs.mjs

import { join } from "node:path"
import { ROOT, runPhp } from "./playground.mjs"

const r = await runPhp({
  blueprint: join(ROOT, "blueprints", "pcp.json"),
  mounts: [[ROOT, "/lmc"]],
  script: "/lmc/tests/phpcs.php",
})

const start = r.out.indexOf("LMC_PHPCS_BEGIN")
const end = r.out.indexOf("LMC_PHPCS_END")
const body = start >= 0 && end >= 0 ? r.out.slice(start + 15, end).trim() : ""
let report
try {
  report = JSON.parse(body.slice(body.indexOf("{")))
} catch {
  console.error(`✖ PHPCS did not run (exit ${r.code}):\n${(body || r.out).slice(-4000)}`)
  process.exit(1)
}

let errors = 0
let warnings = 0
for (const [file, info] of Object.entries(report.files)) {
  for (const m of info.messages) {
    if (m.type === "ERROR") errors++
    else warnings++
    console.log(
      `${m.type === "ERROR" ? "✖" : "!"} ${file.replace("/lmc/leadmaker-connector/", "")}:${m.line} [${m.source}] ${m.message}`,
    )
  }
}
console.log(
  `\nPHPCS (WPCS): ${errors} error(s), ${warnings} warning(s) in ${Object.keys(report.files).length} files`,
)
process.exit(errors || warnings ? 1 : 0)
