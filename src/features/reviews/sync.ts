import "server-only"

import type { Db } from "@/features/connections/sync"
import { ZernioError } from "@/lib/zernio/client"
import { getReview, listReviews, zernioReviewId, type ReviewRow } from "@/lib/zernio/reviews"
import type { Json } from "@/lib/supabase/database.types"

/**
 * The reviews mirror (docs/plans/reviews/01-overview.md). Zernio is the source of truth; every
 * path (Sync now, the cron, a webhook) ends in zernio_store_reviews, so running it twice changes
 * nothing. The first sync of a client imports quietly (no alerts or history for old reviews).
 */

/** Reviews read on the first import of a client, and on a normal sync. */
const FULL_PAGES = 20
const QUICK_PAGES = 2
/** A client is synced by the cron when its last sync is older than this (webhooks do the rest). */
export const SYNC_EVERY_MS = 6 * 60 * 60 * 1000

/** Refusals about one account (not the key, the plan or Zernio itself): the others still sync. */
const ACCOUNT_CODES = new Set([
  "account_not_found",
  "account_parked",
  "invalid_resource_state",
  "platform_api_error",
  "platform_not_supported",
  "reconnect_required",
])
const isAccountProblem = (error: unknown): error is ZernioError =>
  error instanceof ZernioError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 429 &&
  ACCOUNT_CODES.has(error.code ?? "")

export function reviewsProblem(error: unknown): string {
  if (error instanceof ZernioError) {
    if (error.code === "endpoint_not_found")
      return "Shockwave asked Zernio at an address that doesn't exist. A developer needs to fix it."
    if (error.code === "idempotency_key_reused")
      return "A reply to this review was already sent to Facebook in the last 24 hours. Check it on Facebook first."
    if (error.code === "idempotency_conflict")
      return "This reply is still being sent. Check for reviews in a minute."
    if (error.status === 402)
      return "Zernio needs a payment before it can read reviews. An admin can check Zernio billing."
    if (error.code === "insufficient_permissions")
      return "The Zernio API key isn't allowed to use reviews. An admin needs to check its access in Zernio."
    if (isAccountProblem(error) && (error.status === 401 || error.status === 403))
      return "Google or Facebook refused access to this account. Reconnect it in Connections."
    if (error.status === 403)
      return "Zernio's Inbox (reviews) isn't on this Zernio plan. An admin can turn it on in Zernio billing."
    if (error.status === 401)
      return "Zernio rejected the API key. An admin needs to check ZERNIO_API_KEY."
    if (error.status === 429)
      return "Zernio is busy right now (rate limit). Wait a minute and try again."
    if (error.status === 0 || error.status >= 500)
      return "Zernio or Google isn't responding. Try again in a minute."
    return error.message
  }
  return error instanceof Error ? error.message : "Something went wrong. Try again."
}

type Account = { zernio_account_id: string; platform: string }

async function reviewAccounts(db: Db, clientId: string): Promise<Account[]> {
  const { data, error } = await db
    .from("social_accounts")
    .select("zernio_account_id, platform")
    .eq("client_id", clientId)
    .in("platform", ["googlebusiness", "facebook"])
    .eq("status", "connected")
  if (error) throw new Error(`Couldn't read the accounts: ${error.message}`)
  return data ?? []
}

export type SyncResult = {
  inserted: number
  updated: number
  fresh: string[]
  accounts: number
  /** Accounts Zernio refused while the others were read. */
  problem?: string
}

async function store(db: Db, clientId: string, rows: ReviewRow[], quiet: boolean) {
  if (!rows.length) return { inserted: 0, updated: 0, fresh: [] as string[] }
  const { data, error } = await db.rpc("zernio_store_reviews", {
    p_client_id: clientId,
    p_rows: rows as unknown as Json,
    p_quiet: quiet,
  })
  if (error) throw new Error(`Couldn't store the reviews: ${error.message}`)
  const out = (data ?? {}) as { inserted?: number; updated?: number; fresh?: string[] }
  return { inserted: out.inserted ?? 0, updated: out.updated ?? 0, fresh: out.fresh ?? [] }
}

const label = (platform: string) => (platform === "facebook" ? "Facebook" : "Google")

/**
 * Reads a client's reviews from Zernio (service client), one account at a time: Zernio refuses a
 * whole request when one of its accounts can't be read, and a broken Facebook page must not stop
 * the Google reviews. What was refused stays on the page as the sync error.
 */
export async function syncClientReviews(db: Db, clientId: string): Promise<SyncResult> {
  const accounts = await reviewAccounts(db, clientId)
  const { data: settings } = await db
    .from("review_settings")
    .select("reviews_imported_at")
    .eq("client_id", clientId)
    .maybeSingle()
  const firstImport = !settings?.reviews_imported_at
  const total: SyncResult = { inserted: 0, updated: 0, fresh: [], accounts: accounts.length }
  if (!accounts.length) {
    await db.rpc("review_mark_synced", {
      p_client_id: clientId,
      p_full: false,
      p_error: null as unknown as string,
    })
    return total
  }
  try {
    const refused: { platform: string; error: ZernioError }[] = []
    for (const account of accounts) {
      try {
        let cursor: string | null = null
        for (let page = 0; page < (firstImport ? FULL_PAGES : QUICK_PAGES); page++) {
          const result = await listReviews([account.zernio_account_id], cursor)
          const stored = await store(db, clientId, result.reviews, firstImport)
          total.inserted += stored.inserted
          total.updated += stored.updated
          total.fresh.push(...stored.fresh)
          cursor = result.nextCursor
          if (!cursor) break
        }
      } catch (error) {
        if (!isAccountProblem(error)) throw error
        refused.push({ platform: account.platform, error })
      }
    }
    if (refused.length === accounts.length) throw refused[0].error
    await db.rpc("review_mark_synced", {
      p_client_id: clientId,
      p_full: firstImport,
      p_error: null as unknown as string,
    })
    if (refused.length) {
      total.problem = refused
        .map((r) => `${label(r.platform)}: ${reviewsProblem(r.error)}`)
        .join(" ")
      await db.rpc("review_mark_synced", {
        p_client_id: clientId,
        p_full: false,
        p_error: total.problem,
      })
    }
    return total
  } catch (error) {
    await db.rpc("review_mark_synced", {
      p_client_id: clientId,
      p_full: false,
      p_error: reviewsProblem(error),
    })
    throw error
  }
}

/** Clients with a connected Google or Facebook account whose reviews are older than SYNC_EVERY_MS. */
export async function dueReviewClients(db: Db, limit: number): Promise<string[]> {
  const { data: accounts } = await db
    .from("social_accounts")
    .select("client_id")
    .in("platform", ["googlebusiness", "facebook"])
    .eq("status", "connected")
  const ids = [...new Set((accounts ?? []).map((a) => a.client_id))]
  if (!ids.length) return []
  const { data: settings } = await db
    .from("review_settings")
    .select("client_id, reviews_synced_at")
    .in("client_id", ids)
  const last = new Map((settings ?? []).map((s) => [s.client_id, s.reviews_synced_at]))
  const cutoff = Date.now() - SYNC_EVERY_MS
  return ids
    .filter((id) => {
      const at = last.get(id)
      return !at || Date.parse(at) < cutoff
    })
    .sort(
      (a, b) => Date.parse(last.get(a) ?? "1970-01-01") - Date.parse(last.get(b) ?? "1970-01-01"),
    )
    .slice(0, limit)
}

/**
 * A `review.*` webhook: the payload is only a hint. We find the account among our clients and
 * read the review back from Zernio. Returns the client id and the new review ids that want a draft.
 */
export async function processReviewEvent(
  db: Db,
  event: string,
  payload: unknown,
): Promise<{ clientId: string | null; fresh: string[] }> {
  const p = (payload ?? {}) as {
    review?: { id?: unknown }
    account?: { accountId?: unknown; id?: unknown }
  }
  const sentId = typeof p.review?.id === "string" ? p.review.id : null
  const accountId =
    typeof p.account?.accountId === "string"
      ? p.account.accountId
      : typeof p.account?.id === "string"
        ? p.account.id
        : sentId?.includes(":")
          ? sentId.split(":")[0]
          : null
  if (!sentId || !accountId) return { clientId: null, fresh: [] }
  // The webhook names the review the platform's way; we store and read it by Zernio's v2 id.
  const reviewId = zernioReviewId(accountId, sentId)

  const { data: account } = await db
    .from("social_accounts")
    .select("client_id")
    .eq("zernio_account_id", accountId)
    .in("platform", ["googlebusiness", "facebook"])
    .maybeSingle()
  if (!account) return { clientId: null, fresh: [] }

  let row: ReviewRow | null
  if (event === "review.deleted") {
    // Gone at the platform: mark ours deleted and keep what we have (the event carries no text).
    const { data: existing } = await db
      .from("reviews")
      .select(
        "zernio_review_id, zernio_account_id, platform, rating, recommendation, reviewer_name, reviewer_photo_url, anonymous, body, photos, posted_at, edited_at, has_reply, reply_text, reply_at",
      )
      .eq("zernio_review_id", reviewId)
      .eq("client_id", account.client_id)
      .maybeSingle()
    if (!existing) return { clientId: account.client_id, fresh: [] }
    row = { ...existing, platform: existing.platform as ReviewRow["platform"], deleted: true }
  } else {
    row = await getReview(reviewId)
  }
  if (!row) return { clientId: account.client_id, fresh: [] }
  // A new review arriving before the client's first import: import first, quietly.
  const { data: settings } = await db
    .from("review_settings")
    .select("reviews_imported_at")
    .eq("client_id", account.client_id)
    .maybeSingle()
  if (!settings?.reviews_imported_at) {
    const result = await syncClientReviews(db, account.client_id)
    return { clientId: account.client_id, fresh: result.fresh }
  }
  const stored = await store(db, account.client_id, [row], false)
  return { clientId: account.client_id, fresh: stored.fresh }
}
