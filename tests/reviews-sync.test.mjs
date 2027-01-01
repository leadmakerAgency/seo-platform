import assert from "node:assert/strict"
import { afterEach, beforeEach, test } from "node:test"

import { processReviewEvent, reviewsProblem, syncClientReviews } from "@/features/reviews/sync"
import { getZernioApiV2Base } from "@/lib/env.server"
import { request, ZernioError } from "@/lib/zernio/client"
import { listReviews, reviewRow, zernioReviewId } from "@/lib/zernio/reviews"

const GOOGLE = "64e1f0a9e2b5af0012ab34ce"
const FACEBOOK = "64e1f0a9e2b5af0012ab34cf"

/** The example in Zernio's v2 docs (GET /v2/reviews). */
const googleReview = {
  id: `${GOOGLE}:AIe9_BGx1234567890`,
  name: "accounts/123456789/locations/9281089117903930794/reviews/AIe9_BGx1234567890",
  accountId: GOOGLE,
  platform: "googlebusiness",
  locationId: "9281089117903930794",
  rating: 5,
  recommendation: null,
  text: "Great service and friendly staff.",
  createdAt: "2026-11-28T10:30:00.000Z",
  updatedAt: "2026-11-28T10:30:00.000Z",
  reviewer: { id: null, name: "Jordan Lee", profileImage: null, isAnonymous: false },
  hasReply: true,
  reply: { text: "Thank you, we appreciate it!", updatedAt: "2026-11-29T08:00:00.000Z" },
  replies: [],
  photos: ["https://lh3.googleusercontent.com/p/sample"],
  syncedAt: "2026-12-04T09:00:00.000Z",
}
const facebookReview = {
  ...googleReview,
  id: `${FACEBOOK}:1020_3040`,
  name: "1020_3040",
  accountId: FACEBOOK,
  platform: "facebook",
  rating: null,
  recommendation: "positive",
  hasReply: false,
  reply: null,
  photos: [],
}
const page = (data, nextCursor = null) => ({
  status: 200,
  body: { data, pagination: { nextCursor, hasMore: Boolean(nextCursor) } },
})
const v2Error = (status, code, message) => ({
  status,
  body: {
    error: { code, type: "invalid_request_error", message, param: null, issues: [], requestId: "req-1", retryable: false },
  },
})

const realFetch = globalThis.fetch
const env = { key: process.env.ZERNIO_API_KEY, base: process.env.ZERNIO_API_BASE }
let calls
/** Answers every request with `answer(url)`; nothing reaches the network. */
function zernio(answer) {
  globalThis.fetch = async (url) => {
    calls.push(new URL(url))
    const { status, body } = answer(new URL(url))
    return new Response(JSON.stringify(body), { status })
  }
}
beforeEach(() => {
  calls = []
  process.env.ZERNIO_API_KEY = "test-key"
  delete process.env.ZERNIO_API_BASE
})
afterEach(() => {
  globalThis.fetch = realFetch
  for (const [name, value] of [["ZERNIO_API_KEY", env.key], ["ZERNIO_API_BASE", env.base]])
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
})

/** Just enough of the database: the accounts, the settings row, stored reviews and rpc calls. */
function fakeDb({ accounts = [], settings = { reviews_imported_at: "2026-12-10" }, review = null } = {}) {
  const rpcs = []
  const rows = { social_accounts: accounts, review_settings: settings, reviews: review }
  return {
    rpcs,
    marks: () => rpcs.filter((r) => r.name === "review_mark_synced").map((r) => r.args),
    stored: () => rpcs.filter((r) => r.name === "zernio_store_reviews").flatMap((r) => r.args.p_rows),
    from(table) {
      const filters = {}
      const q = {
        select: () => q,
        in: () => q,
        eq: (column, value) => ((filters[column] = value), q),
        maybeSingle: async () => {
          const row = rows[table]
          if (table === "social_accounts")
            return { data: row.find((a) => a.zernio_account_id === filters.zernio_account_id) ?? null }
          if (table === "reviews")
            return { data: row?.zernio_review_id === filters.zernio_review_id ? row : null }
          return { data: row }
        },
        then: (resolve) => resolve({ data: rows[table], error: null }),
      }
      return q
    },
    rpc: async (name, args) => {
      rpcs.push({ name, args })
      return { data: { inserted: args.p_rows?.length ?? 0, updated: 0, fresh: [] }, error: null }
    },
  }
}
const both = [
  { zernio_account_id: GOOGLE, platform: "googlebusiness", client_id: "c1" },
  { zernio_account_id: FACEBOOK, platform: "facebook", client_id: "c1" },
]

test("reviews are asked for at api.zernio.com/v2, everything else stays on v1", async () => {
  zernio(() => page([]))
  await listReviews([GOOGLE], null)
  assert.equal(calls[0].origin + calls[0].pathname, "https://api.zernio.com/v2/reviews")
  assert.equal(calls[0].searchParams.get("accountId"), GOOGLE)
  await request("GET", "/accounts", { safeParse: (data) => ({ success: true, data }) })
  assert.equal(calls[1].origin + calls[1].pathname, "https://zernio.com/api/v1/accounts")
})

test("a configured v1 address still means the real v2 host; a local stand-in keeps its own", () => {
  process.env.ZERNIO_API_BASE = "https://zernio.com/api/v1/"
  assert.equal(getZernioApiV2Base(), "https://api.zernio.com/v2")
  process.env.ZERNIO_API_BASE = "http://localhost:4010/v1"
  assert.equal(getZernioApiV2Base(), "http://localhost:4010/v2")
})

test("a Google review becomes our row", () => {
  const row = reviewRow(googleReview)
  assert.equal(row.zernio_review_id, `${GOOGLE}:AIe9_BGx1234567890`)
  assert.equal(row.platform, "googlebusiness")
  assert.equal(row.rating, 5)
  assert.equal(row.reviewer_name, "Jordan Lee")
  assert.equal(row.reply_text, "Thank you, we appreciate it!")
  assert.equal(row.reply_at, "2026-11-29T08:00:00.000Z")
  assert.deepEqual(row.photos, ["https://lh3.googleusercontent.com/p/sample"])
})

test("a Facebook recommendation has no stars; App Store reviews aren't ours", () => {
  const row = reviewRow(facebookReview)
  assert.deepEqual([row.platform, row.rating, row.recommendation, row.has_reply], ["facebook", null, true, false])
  assert.equal(reviewRow({ ...googleReview, platform: "appstoreconnect" }), null)
})

test("an answer in another shape is an error, never 'no reviews'", async () => {
  zernio(() => ({ status: 200, body: { reviews: [] } }))
  await assert.rejects(listReviews([GOOGLE], null), { name: "ZernioError", code: "bad_response" })
})

test("both error shapes keep their words and code", async () => {
  zernio(() => v2Error(422, "platform_not_supported", "Account x is not active."))
  await assert.rejects(listReviews([GOOGLE], null), {
    status: 422, code: "platform_not_supported", message: "Account x is not active.", requestId: "req-1",
  })
  zernio(() => ({ status: 404, body: { error: "No such API endpoint: GET /api/v2/reviews", code: "endpoint_not_found" } }))
  await assert.rejects(listReviews([GOOGLE], null), { status: 404, code: "endpoint_not_found", message: /No such API endpoint/ })
})

test("each failure says what to do", () => {
  const say = (status, code) => reviewsProblem(new ZernioError("raw words", status, code))
  assert.match(say(404, "endpoint_not_found"), /address that doesn't exist/)
  assert.match(say(403, "inbox_required"), /isn't on this Zernio plan/)
  assert.match(say(403, "insufficient_permissions"), /API key isn't allowed/)
  assert.match(say(403, "platform_api_error"), /Reconnect it/)
  assert.match(say(401, "reconnect_required"), /Reconnect it/)
  assert.match(say(401, "invalid_credentials"), /ZERNIO_API_KEY/)
  assert.match(say(402, "payment_required"), /billing/)
  assert.match(say(429, "rate_limited"), /busy/)
  assert.match(say(503, "temporarily_unavailable"), /isn't responding/)
  assert.equal(say(422, "platform_not_supported"), "raw words")
})

test("a sync reads Google and Facebook, page by page, and clears the old error", async () => {
  zernio((url) => {
    if (url.searchParams.get("accountId") === FACEBOOK) return page([facebookReview])
    return url.searchParams.get("cursor") ? page([{ ...googleReview, id: `${GOOGLE}:two` }]) : page([googleReview], "next")
  })
  const db = fakeDb({ accounts: both })
  const result = await syncClientReviews(db, "c1")
  assert.equal(result.inserted, 3)
  assert.equal(result.problem, undefined)
  assert.deepEqual(db.stored().map((r) => r.zernio_review_id), [`${GOOGLE}:AIe9_BGx1234567890`, `${GOOGLE}:two`, `${FACEBOOK}:1020_3040`])
  assert.deepEqual(db.marks(), [{ p_client_id: "c1", p_full: false, p_error: null }])
})

test("a refused Facebook page doesn't stop the Google reviews, and the page says so", async () => {
  zernio((url) =>
    url.searchParams.get("accountId") === FACEBOOK ? v2Error(422, "platform_not_supported", "The page is not active.") : page([googleReview]),
  )
  const db = fakeDb({ accounts: both, settings: null })
  const result = await syncClientReviews(db, "c1")
  assert.equal(result.inserted, 1)
  assert.equal(result.problem, "Facebook: The page is not active.")
  assert.deepEqual(db.marks().map((m) => [m.p_full, m.p_error]), [[true, null], [false, "Facebook: The page is not active."]])
})

test("when nothing could be read, or the key is wrong, the sync fails with a clear message", async () => {
  zernio(() => v2Error(422, "platform_not_supported", "Not active."))
  let db = fakeDb({ accounts: both })
  await assert.rejects(syncClientReviews(db, "c1"), ZernioError)
  assert.deepEqual(db.marks().map((m) => m.p_error), ["Not active."])

  calls = []
  zernio(() => v2Error(401, "invalid_credentials", "Invalid API key."))
  db = fakeDb({ accounts: both })
  await assert.rejects(syncClientReviews(db, "c1"), ZernioError)
  assert.equal(calls.length, 1)
  assert.match(db.marks()[0].p_error, /ZERNIO_API_KEY/)
})

test("webhook ids become Zernio's v2 ids", () => {
  assert.equal(zernioReviewId(GOOGLE, googleReview.name), googleReview.id)
  assert.equal(zernioReviewId(GOOGLE, "AIe9_BGx1234567890"), googleReview.id)
  assert.equal(zernioReviewId(GOOGLE, googleReview.id), googleReview.id)
  assert.equal(zernioReviewId(FACEBOOK, "1020_3040"), facebookReview.id)
})

test("a new-review webhook reads the review back by its v2 id", async () => {
  zernio(() => ({ status: 200, body: googleReview }))
  const db = fakeDb({ accounts: both })
  const payload = { review: { id: googleReview.name }, account: { id: GOOGLE, accountId: GOOGLE } }
  const { clientId } = await processReviewEvent(db, "review.new", payload)
  assert.equal(clientId, "c1")
  assert.equal(decodeURIComponent(calls[0].pathname), `/v2/reviews/${googleReview.id}`)
  assert.equal(db.stored()[0].body, googleReview.text)
})

test("a deleted review is marked, and keeps its words", async () => {
  zernio(() => assert.fail("a deleted review needs no call"))
  const { deleted, ...saved } = reviewRow(googleReview)
  assert.equal(deleted, false)
  const db = fakeDb({ accounts: both, review: saved })
  await processReviewEvent(db, "review.deleted", { review: { id: googleReview.name, rating: 5 }, account: { accountId: GOOGLE } })
  assert.deepEqual(db.stored(), [{ ...saved, deleted: true }])
})
