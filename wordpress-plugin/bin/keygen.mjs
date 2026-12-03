#!/usr/bin/env node
// Makes the Ed25519 key pair that signs plugin releases (once; see
// docs/plans/wp-connector/10-releases-updates.md).
//
//   node wordpress-plugin/bin/keygen.mjs            make the key, print the public half
//   node wordpress-plugin/bin/keygen.mjs --public   print the public half of the existing key
//
// The private key is written to .env.local as WP_CONNECTOR_SIGNING_KEY and never printed. It
// must stay on the machine that makes releases: not in the repo, not on the web host.
// BACK IT UP (a password manager). Without it no new release can be signed, and every site
// would need the plugin uploaded again by hand.
// The public key goes into the plugin's PUBLIC_KEYS constant (leadmaker-connector.php).

import { appendFileSync, existsSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { ENV_LOCAL, parseEnv } from "./env.mjs"
import { newKeyPair, publicKeyOf } from "./sign.mjs"

const NAME = "WP_CONNECTOR_SIGNING_KEY"

function main() {
  const existing = existsSync(ENV_LOCAL) ? parseEnv(readFileSync(ENV_LOCAL, "utf8"))[NAME] : ""
  if (process.argv.includes("--public")) {
    if (!existing) throw new Error(`${NAME} isn't in .env.local yet. Run this without --public.`)
    console.log(`Public key: ${publicKeyOf(existing)}`)
    return
  }
  if (existing) {
    throw new Error(
      `${NAME} is already in .env.local. A new key would make every installed plugin refuse updates.\n` +
        "To see its public key: node wordpress-plugin/bin/keygen.mjs --public",
    )
  }
  const pair = newKeyPair()
  const text = existsSync(ENV_LOCAL) ? readFileSync(ENV_LOCAL, "utf8") : ""
  appendFileSync(
    ENV_LOCAL,
    `${text && !text.endsWith("\n") ? "\n" : ""}\n# Signs LeadMaker Connector plugin releases. Keep only on the release machine; back it up.\n${NAME}=${pair.seed}\n`,
  )
  console.log(`Wrote ${NAME} to .env.local (not shown).`)
  console.log(`Public key: ${pair.publicKey}`)
  console.log("Put the public key in PUBLIC_KEYS in leadmaker-connector/leadmaker-connector.php.")
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main()
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
