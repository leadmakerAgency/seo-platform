#!/usr/bin/env node
// Publishes a release of the LeadMaker Connector (docs/plans/wp-connector/10-releases-updates.md).
//
//   npm run wp:release -- 1.0.1                 check, build, sign, upload, publish
//   npm run wp:release -- 1.0.1 --dry-run       everything except the upload (nothing leaves this machine)
//   npm run wp:release -- 1.0.1 --channel beta  only sites on the beta channel are offered it
//   npm run wp:release -- 1.0.1 --skip-checks   skip lint, tests and Plugin Check (not for real releases)
//
// Steps: the version is written to the plugin header, the VERSION constant and readme.txt
// (which must already have a "= 1.0.1 =" changelog entry); lint, PHPCS, the smoke test and
// Plugin Check run; the zip is built and signed with WP_CONNECTOR_SIGNING_KEY (.env.local,
// never printed); the zip goes to the private "plugin-releases" bucket and a row to
// wp_plugin_releases. Sites see the update within about 12 hours.
//
// Needs in .env.local: WP_CONNECTOR_SIGNING_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY.

import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

import { build, readVersions } from "./build.mjs"
import { REPO, setting } from "./env.mjs"
import {
  publicKeyOf,
  sha384Hex,
  signRelease,
  SLUG,
  verifyRelease,
  VERSION_PATTERN,
} from "./sign.mjs"

const PLUGIN = join(REPO, "wordpress-plugin", SLUG)
const MAIN = join(PLUGIN, `${SLUG}.php`)
const README = join(PLUGIN, "readme.txt")
const BUCKET = "plugin-releases"

const fail = (message) => {
  throw new Error(message)
}

/** The plugin's requirements and its public keys, read from its files. */
export function readPluginFacts() {
  const main = readFileSync(MAIN, "utf8")
  const readme = readFileSync(README, "utf8")
  const keysBlock = main.match(/^const PUBLIC_KEYS\s*=\s*array\(([\s\S]*?)\);/m)?.[1] ?? ""
  return {
    requiresWp: main.match(/^\s*\*\s*Requires at least:\s*(\S+)/m)?.[1] ?? "",
    requiresPhp: main.match(/^\s*\*\s*Requires PHP:\s*(\S+)/m)?.[1] ?? "",
    testedWp: readme.match(/^Tested up to:\s*(\S+)/m)?.[1] ?? "",
    publicKeys: [...keysBlock.matchAll(/'([0-9a-f]{64})'/g)].map((m) => m[1]),
  }
}

/** The changelog entry of a version from readme.txt ("= 1.0.1 =" up to the next entry). */
export function changelogOf(readme, version) {
  const lines = readme.split(/\r?\n/)
  const start = lines.findIndex((l) => l.trim() === `= ${version} =`)
  if (start < 0) return null
  const out = []
  for (const line of lines.slice(start + 1)) {
    if (/^=+ .* =+$/.test(line.trim())) break
    out.push(line)
  }
  return out.join("\n").trim()
}

/** Write the version to the three places WordPress and the build read it from. */
export function writeVersion(version) {
  const main = readFileSync(MAIN, "utf8")
    .replace(/^(\s*\*\s*Version:\s*)\S+/m, `$1${version}`)
    .replace(/^const VERSION\s*=\s*'[^']+';/m, `const VERSION = '${version}';`)
  writeFileSync(MAIN, main)
  writeFileSync(
    README,
    readFileSync(README, "utf8").replace(/^(Stable tag:\s*)\S+/m, `$1${version}`),
  )
}

function run(label, args) {
  console.log(`· ${label}…`)
  const r = spawnSync(process.execPath, args, { cwd: REPO, stdio: "inherit" })
  if (r.status !== 0) fail(`${label} failed. Nothing was published.`)
}

async function main() {
  const args = process.argv.slice(2)
  const version = args.find((a) => !a.startsWith("--"))
  const dryRun = args.includes("--dry-run")
  const skipChecks = args.includes("--skip-checks")
  const channelAt = args.indexOf("--channel")
  const channel = channelAt >= 0 ? args[channelAt + 1] : "stable"
  if (!version || !VERSION_PATTERN.test(version))
    fail("Usage: npm run wp:release -- <version like 1.0.1> [--channel beta] [--dry-run]")
  if (channel !== "stable" && channel !== "beta") fail("--channel must be stable or beta.")

  const seed = setting("WP_CONNECTOR_SIGNING_KEY")
  if (!seed)
    fail("WP_CONNECTOR_SIGNING_KEY isn't set. Make it once: node wordpress-plugin/bin/keygen.mjs")
  const publicKey = publicKeyOf(seed)
  const facts = readPluginFacts()
  // A release signed with a key the plugin doesn't know would be refused by every site.
  if (!facts.publicKeys.includes(publicKey))
    fail(
      `The signing key doesn't match the plugin's PUBLIC_KEYS (its public key is ${publicKey}). Nothing was published.`,
    )
  if (!facts.requiresWp || !facts.requiresPhp)
    fail("Couldn't read “Requires at least” / “Requires PHP” from the plugin header.")

  const changelog = changelogOf(readFileSync(README, "utf8"), version)
  if (!changelog) fail(`readme.txt has no changelog entry “= ${version} =”. Write one first.`)

  const before = readVersions()
  if (before.header !== version || before.constant !== version || before.stable !== version) {
    writeVersion(version)
    console.log(`· Version set to ${version} in the plugin header, VERSION and readme.txt`)
  }

  if (!skipChecks) {
    run("Static checks", ["wordpress-plugin/bin/lint.mjs"])
    run("PHPCS", ["wordpress-plugin/bin/phpcs.mjs"])
    run("Smoke test (oldest and newest PHP and WordPress)", [
      "wordpress-plugin/bin/test.mjs",
      "7.4:6.0",
      "8.3:latest",
    ])
    run("Plugin Check", ["wordpress-plugin/bin/pcp.mjs"])
  }

  const built = build()
  const zip = readFileSync(built.out)
  const sha384 = sha384Hex(zip)
  const signature = signRelease(seed, version, sha384)
  if (!verifyRelease(publicKey, version, sha384, signature)) fail("The signature didn't verify.")
  console.log(`· Built and signed ${relative(REPO, built.out)} (${zip.length} bytes)`)
  console.log(`  sha384    ${sha384}`)
  console.log(`  signature ${signature}`)

  if (dryRun) {
    console.log("\nDry run: nothing was uploaded.")
    return
  }

  const url = setting("NEXT_PUBLIC_SUPABASE_URL")
  const key = setting("SUPABASE_SECRET_KEY")
  if (!url || !key) fail("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be in .env.local.")
  const { createClient } = await import("@supabase/supabase-js")
  const supabase = createClient(url, key, { auth: { persistSession: false } })

  const { data: existing, error: readError } = await supabase
    .from("wp_plugin_releases")
    .select("version")
    .eq("version", version)
    .maybeSingle()
  if (readError) fail(`Couldn't read the releases: ${readError.message}`)
  // A published version never changes: sites may already have it.
  if (existing) fail(`Version ${version} is already published. Use a higher version number.`)

  const path = `${SLUG}/${version}/${SLUG}.zip`
  const upload = await supabase.storage
    .from(BUCKET)
    .upload(path, zip, { contentType: "application/zip", upsert: false })
  if (upload.error) fail(`Upload failed: ${upload.error.message}`)

  const { error: insertError } = await supabase.from("wp_plugin_releases").insert({
    version,
    channel,
    zip_path: path,
    size_bytes: zip.length,
    sha384,
    signature,
    requires_wp: facts.requiresWp,
    requires_php: facts.requiresPhp,
    tested_wp: facts.testedWp || null,
    changelog,
  })
  if (insertError) {
    await supabase.storage.from(BUCKET).remove([path])
    fail(`Couldn't publish the release: ${insertError.message}`)
  }

  console.log(
    `\n✔ Published ${version} (${channel}). Sites are offered it at their next update check.`,
  )
  console.log("  Commit the version change (plugin header, VERSION, readme.txt).")
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`✖ ${e.message}`)
    process.exit(1)
  })
}
