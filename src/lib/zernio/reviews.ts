import "server-only"

import { z } from "zod"

import { request } from "./client"

/**
 * Zernio reviews, API v2 (docs/plans/reviews/00-research.md): list, read one, reply, edit a
 * Facebook reply, delete a Google reply (which to use: features/reviews/reply.ts). Parsed loosely
 * and normalised to the row zernio_store_reviews takes. Review text, names and photos are
 * untrusted: stored as plain text and only https URLs.
 */

const optStr = z.string().nullish()

const zReply = z
  .looseObject({
    text: optStr,
    comment: optStr,
    createdAt: optStr,
    updatedAt: optStr,
    created: optStr,
    updateTime: optStr,
  })
  .nullish()

export const zReview = z.looseObject({
  id: z.string(),
  accountId: z.union([z.string(), z.number()]).nullish(),
  platform: optStr,
  rating: z.union([z.number(), z.string()]).nullish(),
  recommendation: z.union([z.boolean(), z.string()]).nullish(),
  text: optStr,
  createdAt: optStr,
  updatedAt: optStr,
  reviewer: z
    .looseObject({ name: optStr, profileImage: optStr, isAnonymous: z.boolean().nullish() })
    .nullish(),
  hasReply: z.boolean().nullish(),
  reply: z.union([zReply, z.string()]).nullish(),
  photos: z.array(z.union([z.string(), z.looseObject({ url: optStr })])).nullish(),
})
export type ZernioReview = z.infer<typeof zReview>

/** Strict about the two parts v2 always sends: another shape is an error, never "no reviews". */
const zList = z.looseObject({
  data: z.array(z.unknown()),
  pagination: z.looseObject({ nextCursor: optStr, hasMore: z.boolean().nullish() }),
})

/** One review, or `{ data: review }` / `{ review }`. */
const zOne = z.unknown()

/** The row zernio_store_reviews takes. */
export type ReviewRow = {
  zernio_review_id: string
  zernio_account_id: string
  platform: "googlebusiness" | "facebook"
  rating: number | null
  recommendation: boolean | null
  reviewer_name: string | null
  reviewer_photo_url: string | null
  anonymous: boolean
  body: string | null
  photos: string[]
  posted_at: string | null
  edited_at: string | null
  has_reply: boolean
  reply_text: string | null
  reply_at: string | null
  deleted: boolean
}

const RATING_WORDS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }

function iso(v: string | null | undefined): string | null {
  if (!v) return null
  const t = Date.parse(v)
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}

const https = (v: string | null | undefined) =>
  v && /^https:\/\/\S+$/.test(v) && v.length <= 2000 ? v : null

/** Zernio's review → our row. Null when it isn't a review we can store. */
export function reviewRow(raw: unknown): ReviewRow | null {
  const parsed = zReview.safeParse(raw)
  if (!parsed.success) return null
  const r = parsed.data
  const platform =
    r.platform === "facebook"
      ? "facebook"
      : r.platform === "googlebusiness" || !r.platform
        ? "googlebusiness"
        : null
  if (!platform) return null
  // The composite id is "{accountId}:{reviewId}"; the account comes from either place.
  const accountId =
    r.accountId != null ? String(r.accountId) : r.id.includes(":") ? r.id.split(":")[0] : null
  if (!accountId || !/^[A-Za-z0-9_-]{1,64}$/.test(accountId)) return null

  let rating: number | null = null
  if (typeof r.rating === "number" && r.rating >= 1 && r.rating <= 5) rating = Math.round(r.rating)
  else if (typeof r.rating === "string")
    rating =
      RATING_WORDS[r.rating.toUpperCase()] ?? (/^[1-5]$/.test(r.rating) ? Number(r.rating) : null)

  const reply = typeof r.reply === "string" ? { text: r.reply } : (r.reply ?? null)
  const replyText = reply ? (reply.text ?? reply.comment ?? null) : null
  const hasReply = r.hasReply ?? Boolean(replyText)
  const photos = (r.photos ?? [])
    .map((p) => https(typeof p === "string" ? p : p.url))
    .filter((p): p is string => Boolean(p))
    .slice(0, 20)

  return {
    zernio_review_id: r.id.slice(0, 400),
    zernio_account_id: accountId,
    platform,
    rating,
    recommendation:
      typeof r.recommendation === "boolean"
        ? r.recommendation
        : r.recommendation === "positive"
          ? true
          : r.recommendation === "negative"
            ? false
            : null,
    reviewer_name: r.reviewer?.name?.trim().slice(0, 200) || null,
    reviewer_photo_url: https(r.reviewer?.profileImage),
    anonymous: Boolean(r.reviewer?.isAnonymous),
    body: r.text?.trim().slice(0, 10000) || null,
    photos,
    posted_at: iso(r.createdAt),
    edited_at: iso(r.updatedAt),
    has_reply: hasReply,
    reply_text: hasReply ? (replyText?.slice(0, 4096) ?? null) : null,
    reply_at:
      hasReply && reply
        ? iso(reply.updatedAt ?? reply.updateTime ?? reply.createdAt ?? reply.created)
        : null,
    deleted: false,
  }
}

/**
 * v2's id for a review (`{accountId}:{reviewId}`) from the id a webhook sends: the full Google name
 * (`accounts/…/locations/…/reviews/{reviewId}`) or Facebook's review id.
 */
export function zernioReviewId(accountId: string, platformId: string): string {
  const own = `${accountId}:`
  const id = platformId.startsWith(own) ? platformId.slice(own.length) : platformId
  return own + id.replace(/^accounts\/.*\/reviews\//, "")
}

/**
 * A page of reviews, newest first (up to 25 accounts, but one account Zernio refuses fails the
 * whole request). The first page may refresh the reviews at Google or Facebook, so it gets longer.
 */
export async function listReviews(accountIds: string[], cursor: string | null, limit = 100) {
  const result = await request("GET", "/reviews", zList, {
    v2: true,
    query: { accountId: accountIds.slice(0, 25).join(","), limit, cursor },
    timeoutMs: 20_000,
  })
  return {
    reviews: result.data.map((r) => reviewRow(r)).filter((r): r is ReviewRow => Boolean(r)),
    nextCursor: result.pagination.hasMore === false ? null : (result.pagination.nextCursor ?? null),
  }
}

function unwrap(raw: unknown): unknown {
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>
    if (o.review && typeof o.review === "object") return o.review
    if (o.data && typeof o.data === "object" && !Array.isArray(o.data)) return o.data
  }
  return raw
}

export async function getReview(id: string): Promise<ReviewRow | null> {
  return reviewRow(
    unwrap(await request("GET", `/reviews/${encodeURIComponent(id)}`, zOne, { v2: true })),
  )
}

const zThread = z.looseObject({
  name: z.string().min(1),
  replies: z.array(
    z.looseObject({ id: z.string().min(1), fromPage: z.boolean(), parentId: optStr }),
  ),
})

/**
 * A Facebook review as it is now, with the id to edit its reply by: the Page's latest top-level
 * comment, the one Zernio gives as `reply` (`replies` lists them oldest first).
 */
export async function getFacebookThread(
  id: string,
): Promise<{ row: ReviewRow; commentId: string | null } | null> {
  const raw = unwrap(await request("GET", `/reviews/${encodeURIComponent(id)}`, zOne, { v2: true }))
  const row = reviewRow(raw)
  if (!row) return null
  const thread = zThread.safeParse(raw)
  const own = thread.success
    ? thread.data.replies.filter((c) => c.fromPage && !c.parentId).at(-1)
    : undefined
  return {
    row,
    commentId:
      thread.success && own
        ? [row.zernio_account_id, thread.data.name, own.id].map(encodeURIComponent).join(":")
        : null,
  }
}

/** Changes the text of a Facebook reply in place (Facebook: only comments this app wrote). */
export async function editFacebookReply(commentId: string, text: string): Promise<void> {
  await request("PATCH", `/comments/${encodeURIComponent(commentId)}`, zOne, {
    v2: true,
    body: { text: text.slice(0, 4000) },
    timeoutMs: 30_000,
  })
}

/**
 * Posts a reply. Google keeps a single reply, so this replaces it; on Facebook every call adds a
 * public comment (send an idempotencyKey, and edit an existing reply instead).
 */
export async function replyToReview(
  id: string,
  text: string,
  idempotencyKey?: string,
): Promise<ReviewRow | null> {
  const raw = await request("POST", `/reviews/${encodeURIComponent(id)}/replies`, zOne, {
    v2: true,
    body: { text: text.slice(0, 4000) },
    idempotencyKey,
    timeoutMs: 30_000,
  })
  return reviewRow(unwrap(raw))
}

/** Deletes the reply (Google only: Facebook answers 422 platform_not_supported). */
export async function deleteReviewReply(id: string): Promise<ReviewRow | null> {
  const raw = await request("DELETE", `/reviews/${encodeURIComponent(id)}/replies`, zOne, {
    v2: true,
    timeoutMs: 30_000,
  })
  return reviewRow(unwrap(raw))
}
