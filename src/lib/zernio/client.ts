import "server-only"

import type { z } from "zod"

import { getZernioApiBase, getZernioApiKey, getZernioApiV2Base } from "@/lib/env.server"
import {
  zAccountsList,
  zConnectUrl,
  zDisconnect,
  zErrorBody,
  zHealthList,
  zInvite,
  zProfileCreated,
  zProfilesList,
  zWebhookSaved,
  zWebhooksList,
  type ZernioAccount,
  type ZernioAccountHealth,
  type ZernioWebhook,
} from "./schemas"

/**
 * A small, typed Zernio API client (server only: the API key never reaches the
 * browser). GET requests retry twice on 429/502/503/504; writes never retry
 * automatically, so a timeout can't create something twice.
 */

const TIMEOUT_MS = 10_000
const MAX_GET_RETRIES = 2

export class ZernioError extends Error {
  readonly status: number
  readonly code: string | null
  readonly type: string | null
  readonly requestId: string | null
  readonly dashboardUrl: string | null
  readonly details: Record<string, unknown> | null

  constructor(
    message: string,
    status: number,
    code: string | null = null,
    type: string | null = null,
    requestId: string | null = null,
    dashboardUrl: string | null = null,
    details: Record<string, unknown> | null = null,
  ) {
    super(message)
    this.name = "ZernioError"
    this.status = status
    this.code = code
    this.type = type
    this.requestId = requestId
    this.dashboardUrl = dashboardUrl
    this.details = details
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Query = Record<string, string | number | boolean | null | undefined>

export type RequestOptions = {
  query?: Query
  body?: unknown
  /** Sent as Idempotency-Key: Zernio replays the first answer for 24 hours. */
  idempotencyKey?: string
  /** Publishing calls wait for the platforms, so they get longer than the 10 s default. */
  timeoutMs?: number
  /** API v2 (reviews), on its own host: see getZernioApiV2Base. */
  v2?: boolean
}

/** Shared by posts.ts, blogs.ts and media.ts. */
export async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  schema: z.ZodType<T>,
  { query, body, idempotencyKey, timeoutMs, v2 }: RequestOptions = {},
): Promise<T> {
  const base = v2 ? getZernioApiV2Base() : getZernioApiBase()
  const url = new URL(`${base}${path}`)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "")
      url.searchParams.set(key, String(value))
  }

  for (let attempt = 0; ; attempt++) {
    let response: Response
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${getZernioApiKey()}`,
          Accept: "application/json",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs ?? TIMEOUT_MS),
        cache: "no-store",
      })
    } catch (error) {
      if (method === "GET" && attempt < MAX_GET_RETRIES) {
        await sleep(500 * (attempt + 1))
        continue
      }
      const timedOut = error instanceof Error && error.name === "TimeoutError"
      throw new ZernioError(
        timedOut ? "Zernio didn't answer in time." : "Couldn't reach Zernio.",
        0,
        timedOut ? "timeout" : "network_error",
      )
    }

    const requestId = response.headers.get("x-request-id")
    if (response.ok) {
      const json = response.status === 204 ? {} : await response.json().catch(() => ({}))
      const parsed = schema.safeParse(json)
      if (!parsed.success) {
        throw new ZernioError(
          "Zernio sent a response we didn't expect.",
          502,
          "bad_response",
          null,
          requestId,
        )
      }
      return parsed.data
    }

    const retryable = [429, 502, 503, 504].includes(response.status)
    if (method === "GET" && retryable && attempt < MAX_GET_RETRIES) {
      const retryAfter = Number(response.headers.get("retry-after"))
      await sleep(
        Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 800, 5000),
      )
      continue
    }

    const raw = await response.json().catch(() => ({}))
    const err = zErrorBody.safeParse(raw)
    const e = err.success ? err.data : {}
    const inner = e.error && typeof e.error === "object" ? e.error : null
    const details = inner?.details ?? e.details ?? null
    throw new ZernioError(
      (typeof e.error === "string" ? e.error : inner?.message) ||
        `Zernio returned ${response.status}.`,
      response.status,
      inner?.code ?? e.code ?? null,
      inner?.type ?? e.type ?? null,
      requestId ?? inner?.requestId ?? null,
      e.dashboard_url ??
        (typeof details?.dashboard_url === "string" ? details.dashboard_url : null),
      details,
    )
  }
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

/** The client's Zernio profile (externalId = our client id), created if missing. */
export async function getOrCreateProfile(clientId: string, name: string): Promise<string> {
  const existing = await request("GET", "/profiles", zProfilesList, {
    query: { externalId: clientId },
  })
  const found = existing.profiles.find((p) => p.externalId === clientId)
  if (found) return found._id

  try {
    const created = await request("POST", "/profiles", zProfileCreated, {
      body: { name: name.slice(0, 100), externalId: clientId, description: "LeadMaker client" },
    })
    return created.profile._id
  } catch (error) {
    // A retry or a parallel click: Zernio hands back the profile it already has.
    if (error instanceof ZernioError && error.status === 409) {
      const id = error.details?.existingProfileId
      if (typeof id === "string") return id
      const again = await request("GET", "/profiles", zProfilesList, {
        query: { externalId: clientId },
      })
      const match = again.profiles.find((p) => p.externalId === clientId)
      if (match) return match._id
    }
    throw error
  }
}

export async function deleteProfile(profileId: string) {
  try {
    await request("DELETE", `/profiles/${encodeURIComponent(profileId)}`, zDisconnect)
  } catch (error) {
    if (error instanceof ZernioError && error.status === 404) return
    throw error
  }
}

// ---------------------------------------------------------------------------
// Connecting
// ---------------------------------------------------------------------------

export async function getConnectUrl(input: {
  platform: string
  profileId: string
  redirectUrl: string
  reconnectAccountId?: string | null
}): Promise<string> {
  const result = await request(
    "GET",
    `/connect/${encodeURIComponent(input.platform)}`,
    zConnectUrl,
    {
      query: {
        profileId: input.profileId,
        redirect_url: input.redirectUrl,
        reconnectAccountId: input.reconnectAccountId,
        welcome: true,
        brandName: "LeadMaker",
      },
    },
  )
  return result.authUrl
}

/** A single-use link the client opens to connect their own account. */
export async function createInvite(input: {
  platform: string
  profileId: string
  accountId?: string | null
  expiresInDays?: number
}): Promise<{ url: string; expiresAt: string | null }> {
  const result = await request("POST", "/platform-invites", zInvite, {
    body: {
      profileId: input.profileId,
      platform: input.platform,
      ...(input.accountId ? { accountId: input.accountId } : {}),
      expiresInDays: input.expiresInDays ?? 7,
    },
  })
  return { url: result.invite.inviteUrl, expiresAt: result.invite.expiresAt ?? null }
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

async function listAccountsPaged(profileId: string | undefined, category?: string): Promise<ZernioAccount[]> {
  const all: ZernioAccount[] = []
  let cursor: string | null | undefined
  for (let page = 0; page < 50; page++) {
    const result = await request("GET", "/accounts", zAccountsList, {
      query: { profileId, limit: 500, cursor, category },
    })
    all.push(...result.accounts)
    cursor = result.pagination?.nextCursor
    if (!cursor) break
  }
  return all
}

/**
 * Every account (of one profile, or of the whole team), following the cursor. Analytics
 * connections (Google Search Console) are also asked for by category, in case Zernio lists
 * them apart; duplicates are dropped.
 */
export async function listAccounts(profileId?: string): Promise<ZernioAccount[]> {
  const [main, analytics] = await Promise.all([
    listAccountsPaged(profileId),
    listAccountsPaged(profileId, "analytics").catch(() => [] as ZernioAccount[]),
  ])
  const seen = new Set(main.map((a) => a._id))
  return [...main, ...analytics.filter((a) => !seen.has(a._id))]
}

export async function accountsHealth(profileId?: string): Promise<ZernioAccountHealth[]> {
  const result = await request("GET", "/accounts/health", zHealthList, { query: { profileId } })
  return result.accounts
}

/** Disconnects an account. Zernio keeps it for an hour so a reconnect can restore it. */
export async function deleteAccount(accountId: string): Promise<{ graceEndsAt: string | null }> {
  try {
    const result = await request(
      "DELETE",
      `/accounts/${encodeURIComponent(accountId)}`,
      zDisconnect,
    )
    return { graceEndsAt: result.gracePeriodEndsAt ?? null }
  } catch (error) {
    if (error instanceof ZernioError && error.status === 404) return { graceEndsAt: null }
    throw error
  }
}

// ---------------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------------

export const WEBHOOK_EVENTS = [
  "account.connected",
  "account.disconnected",
  "account.permissions_changed",
  // Content: post status for the Content page (docs/plans/content/07-sync.md).
  "post.scheduled",
  "post.published",
  "post.partial",
  "post.failed",
  "post.cancelled",
  "post.platform.published",
  "post.platform.failed",
  "post.platform.deleted",
  // Reviews: new and changed Google / Facebook reviews (docs/plans/reviews/).
  "review.new",
  "review.updated",
  "review.deleted",
  "review.restored",
] as const

export async function listWebhooks(): Promise<ZernioWebhook[]> {
  const result = await request("GET", "/webhooks/settings", zWebhooksList)
  return result.webhooks
}

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname
  } catch {
    return null
  }
}

/** This app's webhook: the one at this URL, or ours from before the app moved to a new domain. */
export function findOurWebhook(hooks: ZernioWebhook[], url: string): ZernioWebhook | null {
  return hooks.find((w) => w.url === url) ?? hooks.find((w) => w.name === "LeadMaker" && pathOf(w.url) === pathOf(url)) ?? null
}

/** Events the app needs that Zernio doesn't send to this webhook. */
export function missingWebhookEvents(hook: ZernioWebhook): string[] {
  const has = new Set(hook.events ?? [])
  return WEBHOOK_EVENTS.filter((e) => !has.has(e))
}

/** Creates the LeadMaker webhook, or updates the one we have (its address too). */
export async function saveWebhook(url: string, secret: string): Promise<ZernioWebhook | null> {
  const existing = findOurWebhook(await listWebhooks(), url)
  const save = (events: readonly string[]) => {
    const body = { name: "LeadMaker", url, secret, events: [...events], isActive: true }
    return existing
      ? request("PUT", "/webhooks/settings", zWebhookSaved, { body: { webhookId: existing._id, ...body } })
      : request("POST", "/webhooks/settings", zWebhookSaved, { body })
  }
  try {
    return (await save(WEBHOOK_EVENTS)).webhook ?? null
  } catch (error) {
    // Review events need Zernio's Inbox (legacy plans without it answer 403): keep the rest.
    if (error instanceof ZernioError && error.status === 403) {
      return (await save(WEBHOOK_EVENTS.filter((e) => !e.startsWith("review.")))).webhook ?? null
    }
    throw error
  }
}

export async function testWebhook(webhookId: string) {
  await request("POST", "/webhooks/test", zDisconnect, { body: { webhookId } })
}
