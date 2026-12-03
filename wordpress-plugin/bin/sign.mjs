// Release signing for the LeadMaker Connector (docs/plans/wp-connector/10-releases-updates.md).
// No dependencies: Ed25519 from node:crypto. The plugin checks the same thing in PHP
// (includes/class-updater.php), and scripts/wp-connector-check.ts checks both agree.
//
//   message   = "leadmaker-connector\n" + version + "\n" + hex(sha384(zip))
//   signature = hex(Ed25519(private key, message))
//
// The version is part of what is signed, so an old genuine release can't be served again as a
// newer one. Hex (not base64) keeps base64_decode out of the plugin: malware scanners flag it.

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto"

export const SLUG = "leadmaker-connector"
export const VERSION_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+$/

// DER wrappers around a raw 32-byte Ed25519 key (RFC 8410).
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex")
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex")

const isHex = (s, bytes) => typeof s === "string" && new RegExp(`^[0-9a-f]{${bytes * 2}}$`).test(s)

function privateKey(seedHex) {
  if (!isHex(seedHex, 32)) throw new Error("The signing key must be 64 hex characters.")
  return createPrivateKey({
    key: Buffer.concat([PKCS8_PREFIX, Buffer.from(seedHex, "hex")]),
    format: "der",
    type: "pkcs8",
  })
}

function publicKey(publicHex) {
  if (!isHex(publicHex, 32)) throw new Error("A public key must be 64 hex characters.")
  return createPublicKey({
    key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicHex, "hex")]),
    format: "der",
    type: "spki",
  })
}

/** A new key pair: { seed, publicKey }, both hex. The seed is the secret. */
export function newKeyPair() {
  const { privateKey: priv, publicKey: pub } = generateKeyPairSync("ed25519")
  return {
    seed: priv.export({ format: "der", type: "pkcs8" }).subarray(-32).toString("hex"),
    publicKey: pub.export({ format: "der", type: "spki" }).subarray(-32).toString("hex"),
  }
}

/** The public key (hex) that belongs to a signing key. */
export function publicKeyOf(seedHex) {
  return createPublicKey(privateKey(seedHex))
    .export({ format: "der", type: "spki" })
    .subarray(-32)
    .toString("hex")
}

export const sha384Hex = (buffer) => createHash("sha384").update(buffer).digest("hex")

/** What is signed for a release. */
export function releaseMessage(version, sha384) {
  if (!VERSION_PATTERN.test(version)) throw new Error(`Not a version: ${version}`)
  if (!isHex(sha384, 48)) throw new Error("sha384 must be 96 hex characters.")
  return `${SLUG}\n${version}\n${sha384}`
}

/** Hex signature of a release. */
export function signRelease(seedHex, version, sha384) {
  return sign(
    null,
    Buffer.from(releaseMessage(version, sha384), "utf8"),
    privateKey(seedHex),
  ).toString("hex")
}

/** Whether `signatureHex` is a genuine signature of this release by `publicHex`. */
export function verifyRelease(publicHex, version, sha384, signatureHex) {
  if (!isHex(signatureHex, 64)) return false
  try {
    return verify(
      null,
      Buffer.from(releaseMessage(version, sha384), "utf8"),
      publicKey(publicHex),
      Buffer.from(signatureHex, "hex"),
    )
  } catch {
    return false
  }
}
