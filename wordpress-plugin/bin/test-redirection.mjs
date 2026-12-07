#!/usr/bin/env node
// Runs tests/redirection.php against the real Redirection plugin, installed from wordpress.org
// into a fresh WordPress Playground.
//
//   node wordpress-plugin/bin/test-redirection.mjs
//   LMC_SEO_PHP=7.4 LMC_SEO_WP=6.4 node wordpress-plugin/bin/test-redirection.mjs

import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ROOT, runPhp } from "./playground.mjs"

const php = process.env.LMC_SEO_PHP || "8.3"
const wp = process.env.LMC_SEO_WP || "latest"
const dir = mkdtempSync(join(tmpdir(), "lmc-redirection-"))
const blueprint = join(dir, "redirection.json")
writeFileSync(
  blueprint,
  JSON.stringify({
    steps: [
      {
        step: "installPlugin",
        pluginData: { resource: "wordpress.org/plugins", slug: "redirection" },
        options: { activate: true },
      },
    ],
  }),
)

const r = await runPhp({
  php,
  wp,
  blueprint,
  mounts: [
    [join(ROOT, "leadmaker-connector"), "/wordpress/wp-content/plugins/leadmaker-connector"],
    [join(ROOT, "tests"), "/lmc-tests"],
  ],
  script: "/lmc-tests/redirection.php",
})
const line = r.out.split(/\r?\n/).find((l) => l.startsWith("LMC_RESULT "))
let result = null
try {
  result = line ? JSON.parse(line.slice(11)) : null
} catch {
  result = null
}
if (!result) {
  console.error(r.out.slice(-4000))
  console.error("✘ No result from the Redirection test.")
  process.exit(1)
}
const ok = result.failed.length === 0 && result.notices.length === 0
console.log(
  `${ok ? "✔" : "✘"} Redirection (database ${result.redirection ?? "?"}) · PHP ${php} · WP ${wp}: ${result.passed} checks passed${result.failed.length ? `, ${result.failed.length} failed` : ""} in ${r.seconds}s`,
)
for (const [name, , detail] of result.failed) console.log(`    - ${name}${detail ? `: ${detail}` : ""}`)
for (const n of result.notices) console.log(`    notice: ${n}`)
process.exit(ok ? 0 : 1)
