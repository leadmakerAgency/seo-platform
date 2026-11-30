import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * Signed requests between Shockwave and the LeadMaker Connector plugin
 * (docs/plans/wp-connector/03-connection-and-auth.md). Pure: no I/O, so the same vectors
 * are checked here (scripts/wp-connector-check.ts) and in PHP (tests/smoke.php).
 *
 *   canonical = METHOD \n PATH \n TIMESTAMP \n NONCE \n hex(sha256(body))
 *   signature = hex(HMAC-SHA256(key = the secret's 64 hex characters as text, canonical))
 *
 * PATH is fixed per endpoint ("/lmc/v1/rpc", "/api/wp/events"), whatever transport carries
 * the request. Hex (not base64) keeps base64_decode out of the plugin: malware scanners flag it.
 */

export const RPC_PATH = "/lmc/v1/rpc"
export const EVENTS_PATH = "/api/wp/events"
/** How far a request's timestamp may be from our clock. */
export const MAX_SKEW_SECONDS = 300
export const MAX_BODY_BYTES = 2 * 1024 * 1024

export const HEADERS = {
  connection: "x-lmc-connection",
  timestamp: "x-lmc-timestamp",
  nonce: "x-lmc-nonce",
  signature: "x-lmc-signature",
} as const

export const sha256Hex = (data: string | Buffer) => createHash("sha256").update(data).digest("hex")

export function canonicalString(
  method: string,
  path: string,
  timestamp: number | string,
  nonce: string,
  body: string,
) {
  return `${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${sha256Hex(Buffer.from(body, "utf8"))}`
}

export function signature(secret: string, canonical: string) {
  return createHmac("sha256", secret).update(canonical, "utf8").digest("hex")
}

export const isSecret = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{64}$/.test(s)

/** Headers for a signed POST. `now` (unix seconds) and `nonce` are for tests. */
export function signedHeaders(opts: {
  connectionId: string
  secret: string
  path: string
  body: string
  now?: number
  nonce?: string
}): Record<string, string> {
  const ts = opts.now ?? Math.floor(Date.now() / 1000)
  const nonce = opts.nonce ?? randomBytes(16).toString("hex")
  return {
    "content-type": "application/json",
    "X-LMC-Connection": opts.connectionId,
    "X-LMC-Timestamp": String(ts),
    "X-LMC-Nonce": nonce,
    "X-LMC-Signature": signature(
      opts.secret,
      canonicalString("POST", opts.path, ts, nonce, opts.body),
    ),
  }
}

export type VerifyResult =
  { ok: true; nonce: string } | { ok: false; reason: "missing" | "stale" | "signature" }

/** Checks a signed request's headers and body (replayed nonces are checked by the caller). */
export function verifySigned(opts: {
  secret: string
  method: string
  path: string
  body: string
  timestamp: string | null
  nonce: string | null
  signature: string | null
  now?: number
}): VerifyResult {
  const { timestamp, nonce, signature: sig } = opts
  if (
    !timestamp ||
    !nonce ||
    !sig ||
    !/^\d{9,11}$/.test(timestamp) ||
    !/^[0-9a-f]{32}$/.test(nonce) ||
    !/^[0-9a-f]{64}$/.test(sig)
  ) {
    return { ok: false, reason: "missing" }
  }
  const now = opts.now ?? Math.floor(Date.now() / 1000)
  if (Math.abs(now - Number(timestamp)) > MAX_SKEW_SECONDS) return { ok: false, reason: "stale" }
  const want = Buffer.from(
    signature(opts.secret, canonicalString(opts.method, opts.path, timestamp, nonce, opts.body)),
    "hex",
  )
  const got = Buffer.from(sig, "hex")
  if (got.length !== want.length || !timingSafeEqual(got, want))
    return { ok: false, reason: "signature" }
  return { ok: true, nonce }
}
