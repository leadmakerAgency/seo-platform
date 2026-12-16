import "server-only"

import { gunzipSync } from "node:zlib"

import { safeHost } from "@/features/backlinks/ai-search/fetcher"
import { getOnboardingHost } from "@/lib/env.server"
import { bareHost, cleanUrl } from "./urls"

/**
 * Reads public pages of a client's own site (plan section 3b). GET only, no cookies, no login.
 * Private addresses are refused (again after each redirect), other sites are never followed, one
 * request a second per site, 8 seconds and 1.5 MB at most. Says honestly who it is.
 */

export const BOT = "LeadMakerBot"

const TIMEOUT_MS = 8000
const MAX_BYTES = 1_500_000
const MAX_REDIRECTS = 3
const GAP_MS = 1000

const userAgent = () => `${BOT}/1.0 (+https://${getOnboardingHost() ?? "shockwave.leadmaker.agency"}/bot)`

const lastHit = new Map<string, number>()
async function politeWait(host: string) {
  const at = Math.max(Date.now(), (lastHit.get(host) ?? 0) + GAP_MS)
  lastHit.set(host, at)
  if (lastHit.size > 1000) lastHit.clear()
  const wait = at - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
}

export type SiteResponse =
  | { kind: "ok"; status: number; url: string; body: string; etag: string | null; lastModified: string | null; noindex: boolean }
  | { kind: "same"; status: 304 }
  | { kind: "gone"; status: number }
  | { kind: "blocked"; status: number }
  /** Redirects to another site. */
  | { kind: "away"; status: number; url: string }
  | { kind: "not_html"; status: number }
  | { kind: "error"; status: number | null; message: string }

export async function siteGet(
  rawUrl: string,
  hosts: Set<string>,
  opts: { etag?: string | null; lastModified?: string | null; accept?: "html" | "any" } = {},
): Promise<SiteResponse> {
  let url = cleanUrl(rawUrl)
  if (!url) return { kind: "error", status: null, message: "Not a web address." }
  let status = 0
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!hosts.has(bareHost(url.hostname))) return { kind: "away", status, url: url.href }
    const safety = await safeHost(url.hostname)
    if (safety !== "ok") {
      return { kind: "error", status: null, message: safety === "unsafe" ? "Private or internal address." : "The domain doesn't resolve." }
    }
    await politeWait(bareHost(url.hostname))
    let res: Response
    try {
      res = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "user-agent": userAgent(),
          accept: opts.accept === "any" ? "*/*" : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          ...(opts.etag ? { "if-none-match": opts.etag } : {}),
          ...(opts.lastModified ? { "if-modified-since": opts.lastModified } : {}),
        },
      })
    } catch (e) {
      const slow = e instanceof Error && e.name === "TimeoutError"
      return { kind: "error", status: null, message: slow ? "The site took too long to answer." : "Couldn't reach the site." }
    }
    status = res.status
    if (status === 304) return { kind: "same", status: 304 }
    if (status >= 300 && status < 400) {
      await res.body?.cancel().catch(() => {})
      const next = cleanUrl(res.headers.get("location") ?? "", url.href)
      if (!next) return { kind: "error", status, message: "A redirect without an address." }
      url = next
      continue
    }
    if (status === 404 || status === 410) return done(res, { kind: "gone", status })
    if (status === 401 || status === 403 || status === 429 || status === 451) return done(res, { kind: "blocked", status })
    if (status !== 200) return done(res, { kind: "error", status, message: `The site answered with an error (${status}).` })

    const type = res.headers.get("content-type") ?? ""
    if (opts.accept !== "any" && type && !/html|xhtml/i.test(type)) return done(res, { kind: "not_html", status })
    let bytes: Uint8Array
    try {
      bytes = await readCapped(res)
      // Sitemaps are often .gz files; pages are unpacked by fetch itself.
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes, { maxOutputLength: 20_000_000 })
    } catch {
      return { kind: "error", status, message: "The answer broke off." }
    }
    return {
      kind: "ok",
      status,
      url: url.href,
      body: decode(bytes, type),
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
      noindex: /noindex|none/i.test(res.headers.get("x-robots-tag") ?? ""),
    }
  }
  return { kind: "error", status, message: "Too many redirects." }
}

function done<T extends SiteResponse>(res: Response, out: T): T {
  void res.body?.cancel().catch(() => {})
  return out
}

async function readCapped(res: Response): Promise<Uint8Array> {
  const reader = res.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < MAX_BYTES) {
    const { done: end, value } = await reader.read()
    if (end) break
    chunks.push(value)
    size += value.byteLength
  }
  if (size >= MAX_BYTES) await reader.cancel().catch(() => {})
  return Buffer.concat(chunks).subarray(0, MAX_BYTES)
}

/** Old sites still use Windows or Latin letters; the header or a <meta> says so. */
function decode(bytes: Uint8Array, type: string): string {
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 2048))
  const name = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1] ?? "utf-8"
  try {
    return new TextDecoder(name, { fatal: false }).decode(bytes)
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes)
  }
}
