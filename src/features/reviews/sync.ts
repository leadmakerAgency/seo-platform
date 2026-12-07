import "server-only"

import type { Db } from "@/features/connections/sync"
import { ZernioError } from "@/lib/zernio/client"
import { getReview, listReviews, reviewRow, type ReviewRow } from "@/lib/zernio/reviews"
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

export function reviewsProblem(error: unknown): string {
  if (error instanceof ZernioError) {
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

type Account = { zernio_account_id: string }

async function reviewAccounts(db: Db, clientId: string): Promise<Account[]> {
  const { data, error } = await db
    .from("social_accounts")
    .select("zernio_account_id")
    .eq("client_id", clientId)
    .in("platform", ["googlebusiness", "facebook"])
    .eq("status", "connected")
  if (error) throw new Error(`Couldn't read the accounts: ${error.message}`)
  return data ?? []
}

export type SyncResult = { inserted: number; updated: number; fresh: string[]; accounts: number }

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

/** Reads a client's reviews from Zernio (service client). */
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
    let cursor: string | null = null
    for (let page = 0; page < (firstImport ? FULL_PAGES : QUICK_PAGES); page++) {
      const result = await listReviews(
        accounts.map((a) => a.zernio_account_id),
        cursor,
      )
      const stored = await store(db, clientId, result.reviews, firstImport)
      total.inserted += stored.inserted
      total.updated += stored.updated
      total.fresh.push(...stored.fresh)
      cursor = result.nextCursor
      if (!cursor) break
    }
    await db.rpc("review_mark_synced", {
      p_client_id: clientId,
      p_full: firstImport,
      p_error: null as unknown as string,
    })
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
  const reviewId = typeof p.review?.id === "string" ? p.review.id : null
  const accountId =
    typeof p.account?.accountId === "string"
      ? p.account.accountId
      : reviewId?.includes(":")
        ? reviewId.split(":")[0]
        : null
  if (!reviewId || !accountId) return { clientId: null, fresh: [] }

  const { data: account } = await db
    .from("social_accounts")
    .select("client_id")
    .eq("zernio_account_id", accountId)
    .in("platform", ["googlebusiness", "facebook"])
    .maybeSingle()
  if (!account) return { clientId: null, fresh: [] }

  let row: ReviewRow | null
  if (event === "review.deleted") {
    // Gone at the platform: mark ours deleted (keep what we have).
    const { data: existing } = await db
      .from("reviews")
      .select("zernio_review_id")
      .eq("zernio_review_id", reviewId)
      .eq("client_id", account.client_id)
      .maybeSingle()
    if (!existing) return { clientId: account.client_id, fresh: [] }
    row = reviewRow({ ...(p.review as object), id: reviewId, accountId }, true)
    try {
      const current = await getReview(reviewId)
      if (current) row = { ...current, deleted: true }
    } catch {
      // A deleted review may not be readable any more; the hint is enough to mark it.
    }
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
