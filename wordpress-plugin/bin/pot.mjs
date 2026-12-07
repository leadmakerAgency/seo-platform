#!/usr/bin/env node
// Regenerates languages/leadmaker-connector.pot with `wp i18n make-pot`, inside
// WordPress Playground (no local PHP needed).
//
//   node wordpress-plugin/bin/pot.mjs

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { ROOT, runWpCli } from "./playground.mjs"

const PLUGIN = join(ROOT, "leadmaker-connector")
const POT = join(PLUGIN, "languages", "leadmaker-connector.pot")

const r = await runWpCli({
  mounts: [[PLUGIN, "/wordpress/wp-content/plugins/leadmaker-connector"]],
  command: [
    "i18n",
    "make-pot",
    "/wordpress/wp-content/plugins/leadmaker-connector",
    "/wordpress/wp-content/plugins/leadmaker-connector/languages/leadmaker-connector.pot",
    "--slug=leadmaker-connector",
    "--domain=leadmaker-connector",
    "--package-name=LeadMaker Connector",
  ],
})

if (!r.ran || !existsSync(POT) || !/Success/i.test(r.body)) {
  console.error(`✖ make-pot failed (exit ${r.code}):\n${r.body || r.out.slice(-3000)}`)
  process.exit(1)
}

// Drop the creation date so the file only changes when strings change, and point
// bug reports at our help page instead of WordPress.org (we're not listed there).
const pot = readFileSync(POT, "utf8")
  .replace(/^"POT-Creation-Date: .*\\n"\r?\n/m, "")
  .replace(
    /^"Report-Msgid-Bugs-To: .*\\n"$/m,
    '"Report-Msgid-Bugs-To: https://shockwave.leadmaker.agency/connector\\n"',
  )
writeFileSync(POT, pot)
const count = (pot.match(/^msgid "(?!")/gm) || []).length
console.log(`✔ ${POT.slice(ROOT.length + 1)}: ${count} strings`)
