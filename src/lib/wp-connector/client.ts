import { RPC_PATH, signedHeaders } from "./sign"
import { isCallableSiteUrl, siteHost } from "./site"

/**
 * Calls an operation on a connected site (docs/plans/wp-connector/03-connection-and-auth.md).
 * Three ways in, tried in order and starting with the one that worked last:
 *   rest        {rest_url}lmc/v1/rpc
 *   rest_route  {home}/?rest_route=/lmc/v1/rpc   (plain permalinks, REST rewrites blocked)
 *   ajax        {ajax_url}?action=lmc_rpc        (REST switched off by a security plugin)
 * A clear answer from the plugin (even an error) ends the search; a missing route, a firewall
 * page or a network error moves on to the next way in. Redirects are not followed: a POST must
 * reach the address we were given.
 */

export type Transport = "rest" | "rest_route" | "ajax"
export const TRANSPORTS: Transport[] = ["rest", "rest_route", "ajax"]

export type SiteTarget = {
  id: string
  homeUrl: string
  siteUrl?: string | null
  restUrl?: string | null
  ajaxUrl?: string | null
  transport?: Transport | null
}

export type CallErrorCode =
  | "scope_disabled"
  | "not_found"
  | "forbidden"
  | "invalid"
  | "conflict"
  | "unsupported"
  | "internal"
  | "unknown_op"
  | "bad_signature"
  | "not_connected"
  | "plugin_missing"
  | "blocked"
  | "unreachable"
  | "unsafe_url"
  // Redirects (phase 8): the address is already redirected, is a live page, or would loop.
  | "exists"
  | "live_page"
  | "loop"
  | "chain"

export type CallResult<T = unknown> =
  | { ok: true; data: T; transport: Transport; pluginVersion: string | null }
  | {
      ok: false
      code: CallErrorCode
      message: string
      transport: Transport | null
      /** Extra data some errors carry, e.g. a conflict's current values. */
      details?: Record<string, unknown>
    }

type Fetcher = typeof fetch

/** Readable text for each failure, for the Connections card and the team. */
export function describeError(code: CallErrorCode, detail?: string): string {
  switch (code) {
    case "scope_disabled":
      return "The site owner switched this off in the LeadMaker Connector settings."
    case "forbidden":
      return "The WordPress user who approved the connection can no longer do this. Reconnect with an administrator."
    case "bad_signature":
      return "The site rejected our signature. Its clock may be wrong, or the site was reconnected elsewhere: reconnect it."
    case "not_connected":
      return "The plugin isn't connected any more (it was disconnected in WordPress). Reconnect the site."
    case "plugin_missing":
      return "The LeadMaker Connector plugin isn't active on the site. It may have been deactivated or deleted."
    case "blocked":
      return "A firewall or security plugin (Wordfence, Cloudflare…) blocked our requests. Send the client the firewall guide."
    case "unreachable":
      return `The site didn't answer${detail ? ` (${detail})` : ""}. It may be down or very slow.`
    case "unsafe_url":
      return "The site's address isn't a public https address."
    case "unknown_op":
      return "The plugin is too old for this. Update the LeadMaker Connector (Dashboard → Updates)."
    default:
      return detail || "The site returned an error."
  }
}

function trimSlash(u: string) {
  return u.replace(/\/+$/, "")
}

/** The URL for a transport, or null when the site's addresses don't allow it. */
export function transportUrl(target: SiteTarget, t: Transport, allowLocal = false): string | null {
  const home = trimSlash(target.homeUrl)
  const hosts = new Set([siteHost(target.homeUrl), siteHost(target.siteUrl)].filter(Boolean))
  // REST and ajax addresses come from the plugin: use them only on the site's own host.
  const own = (u: string | null | undefined) =>
    u && hosts.has(siteHost(u)) && isCallableSiteUrl(u, allowLocal) ? u : null
  let url: string
  if (t === "rest") {
    const rest = own(target.restUrl)
    url = rest
      ? `${rest.endsWith("/") ? rest : `${rest}/`}lmc/v1/rpc`
      : `${home}/wp-json/lmc/v1/rpc`
  } else if (t === "rest_route") {
    url = `${home}/?rest_route=${encodeURIComponent(RPC_PATH)}`
  } else {
    const ajax =
      own(target.ajaxUrl) ??
      `${trimSlash(target.siteUrl && own(target.siteUrl) ? target.siteUrl : home)}/wp-admin/admin-ajax.php`
    url = `${ajax}${ajax.includes("?") ? "&" : "?"}action=lmc_rpc`
  }
  return isCallableSiteUrl(url, allowLocal) ? url : null
}

/**
 * The JSON object in a response body. Sites that display PHP notices print them before (or
 * after) the JSON, so when the whole body doesn't parse, the plugin's own {"ok":…} object is
 * looked for inside it.
 */
export function parseAnswer(text: string): Record<string, unknown> | null {
  const asObject = (raw: string) => {
    try {
      const v: unknown = JSON.parse(raw)
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
  // trim() also drops a byte-order mark.
  const trimmed = text.trim()
  if (!trimmed) return null
  const whole = asObject(trimmed)
  if (whole) return whole
  const start = trimmed.search(/\{"ok":(true|false)[,}]/)
  if (start < 0) return null
  const end = trimmed.lastIndexOf("}")
  return end > start ? asObject(trimmed.slice(start, end + 1)) : null
}

type Attempt =
  | { kind: "answer"; result: CallResult }
  | { kind: "missing" }
  | { kind: "blocked"; status: number }
  | { kind: "network"; detail: string }

async function attempt(
  url: string,
  t: Transport,
  headers: Record<string, string>,
  body: string,
  timeoutMs: number,
  fetcher: Fetcher,
): Promise<Attempt> {
  let res: Response
  try {
    res = await fetcher(url, {
      method: "POST",
      headers: { ...headers, accept: "application/json", "user-agent": "LeadMaker-Shockwave/1.0" },
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    const name = (error as { name?: string })?.name
    return { kind: "network", detail: name === "TimeoutError" ? "timed out" : "no connection" }
  }
  const text = await res.text().catch(() => "")
  const obj = parseAnswer(text)

  // Our plugin always answers {ok: …}.
  if (obj && typeof obj.ok === "boolean") {
    const pluginVersion = typeof obj.plugin_version === "string" ? obj.plugin_version : null
    if (obj.ok)
      return { kind: "answer", result: { ok: true, data: obj.data, transport: t, pluginVersion } }
    const err = (obj.error ?? {}) as { code?: unknown; message?: unknown; details?: unknown }
    const code = (typeof err.code === "string" ? err.code : "internal") as CallErrorCode
    const message = typeof err.message === "string" ? err.message.slice(0, 300) : undefined
    const details =
      err.details && typeof err.details === "object" && !Array.isArray(err.details)
        ? (err.details as Record<string, unknown>)
        : undefined
    return {
      kind: "answer",
      result: {
        ok: false,
        code,
        message: describeError(code, message),
        transport: t,
        ...(details ? { details } : {}),
      },
    }
  }
  if (res.status >= 300 && res.status < 400) return { kind: "blocked", status: res.status }
  // WordPress without our route: rest_no_route (404) or admin-ajax's "0" (400).
  if (
    res.status === 404 ||
    (obj && obj.code === "rest_no_route") ||
    (t === "ajax" && text.trim() === "0")
  ) {
    return { kind: "missing" }
  }
  if (
    res.status === 401 ||
    res.status === 403 ||
    res.status === 406 ||
    res.status === 429 ||
    res.status === 503
  ) {
    return { kind: "blocked", status: res.status }
  }
  if (res.status >= 500) return { kind: "network", detail: `HTTP ${res.status}` }
  return { kind: "blocked", status: res.status }
}

/** The site's time (unix seconds) from a refused timestamp, when it's far from ours. */
function siteClock(result: CallResult): number | null {
  if (result.ok || result.code !== "bad_signature") return null
  const time = result.details?.time
  if (typeof time !== "number" || !Number.isInteger(time) || time <= 0) return null
  return Math.abs(time - Math.floor(Date.now() / 1000)) > 240 ? time : null
}

/**
 * Runs `op` on the site. Read-only ops are retried once on a network error.
 * `fetcher`, `now` and `nonce` exist for tests.
 */
export async function callSite<T = unknown>(
  target: SiteTarget,
  secret: string,
  op: string,
  args: Record<string, unknown> = {},
  opts: {
    read?: boolean
    timeoutMs?: number
    allowLocal?: boolean
    fetcher?: Fetcher
    only?: Transport
  } = {},
): Promise<CallResult<T>> {
  const allowLocal = opts.allowLocal ?? false
  const fetcher = opts.fetcher ?? fetch
  const timeoutMs = opts.timeoutMs ?? 30_000
  if (!isCallableSiteUrl(target.homeUrl, allowLocal)) {
    return { ok: false, code: "unsafe_url", message: describeError("unsafe_url"), transport: null }
  }
  const order = opts.only
    ? [opts.only]
    : target.transport
      ? [target.transport, ...TRANSPORTS.filter((t) => t !== target.transport)]
      : TRANSPORTS

  let missing = 0
  let blocked = 0
  let network: string | null = null
  for (const t of order) {
    const url = transportUrl(target, t, allowLocal)
    if (!url) continue
    for (let tries = 0; tries < (opts.read ? 2 : 1); tries++) {
      // A fresh nonce for every request: the plugin refuses a nonce it has seen.
      const body = JSON.stringify({ op, args, request_id: crypto.randomUUID() })
      const send = (now?: number) =>
        attempt(
          url,
          t,
          signedHeaders({ connectionId: target.id, secret, path: RPC_PATH, body, now }),
          body,
          timeoutMs,
          fetcher,
        )
      let a = await send()
      // The site's clock is wrong (it refused our timestamp and told us its time): sign once
      // more with its time. The request wasn't run, so this is safe for writes too.
      const siteTime = a.kind === "answer" ? siteClock(a.result) : null
      if (siteTime !== null) a = await send(siteTime)
      if (a.kind === "answer") return a.result as CallResult<T>
      if (a.kind === "network") {
        network = a.detail
        continue
      }
      if (a.kind === "missing") missing++
      else blocked++
      break
    }
  }
  const tried = order.length
  if (missing === tried)
    return {
      ok: false,
      code: "plugin_missing",
      message: describeError("plugin_missing"),
      transport: null,
    }
  if (blocked > 0 && !network)
    return { ok: false, code: "blocked", message: describeError("blocked"), transport: null }
  if (network && !blocked && !missing) {
    return {
      ok: false,
      code: "unreachable",
      message: describeError("unreachable", network),
      transport: null,
    }
  }
  if (blocked > 0)
    return { ok: false, code: "blocked", message: describeError("blocked"), transport: null }
  return {
    ok: false,
    code: "unreachable",
    message: describeError("unreachable", network ?? undefined),
    transport: null,
  }
}
