import assert from "node:assert/strict"
import { afterEach, beforeEach, test } from "node:test"

import { replyRules } from "@/features/reviews/constants"
import { removeReply, ReplyChangedError, sendReply } from "@/features/reviews/reply"
import { reviewsProblem } from "@/features/reviews/sync"

const GOOGLE = "64e1f0a9e2b5af0012ab34ce"
const FACEBOOK = "64e1f0a9e2b5af0012ab34cf"
const googleId = `${GOOGLE}:AIe9_BGx1234567890`
const facebookId = `${FACEBOOK}:1020_3040`

const comment = (id, text, more = {}) => ({
  id, text, createdAt: "2026-11-29T08:00:00.000Z", parentId: null, fromPage: true, author: { id: "1020", name: "King Air" }, ...more,
})
/** A Facebook review as Zernio v2 sends it; `reply` is the Page's latest top-level comment. */
const facebookReview = (replies = []) => {
  const own = replies.filter((c) => c.fromPage && !c.parentId).at(-1)
  return {
    id: facebookId, name: "1020_3040", accountId: FACEBOOK, platform: "facebook", locationId: "1020", rating: null,
    recommendation: "positive", text: "Nice people.", createdAt: "2026-11-28T10:30:00.000Z", updatedAt: null,
    reviewer: { id: "77", name: "Jordan Lee", profileImage: null, isAnonymous: null },
    hasReply: Boolean(own), reply: own ? { text: own.text, updatedAt: own.createdAt } : null, replies, photos: [], syncedAt: null,
  }
}
const googleReview = (text) => ({
  ...facebookReview(), id: googleId, name: `accounts/1/locations/2/reviews/AIe9_BGx1234567890`, accountId: GOOGLE,
  platform: "googlebusiness", rating: 5, recommendation: null, hasReply: Boolean(text),
  reply: text ? { text, updatedAt: "2026-11-29T08:00:00.000Z" } : null,
})
const ok = (body) => ({ status: 200, body })
const refused = (status, code) => ({ status, body: { error: { code, type: "x", message: "raw words", requestId: "r" } } })

const google = (has_reply) => ({ client_id: "c1", zernio_review_id: googleId, platform: "googlebusiness", has_reply })
const facebook = (has_reply) => ({ client_id: "c1", zernio_review_id: facebookId, platform: "facebook", has_reply })

const realFetch = globalThis.fetch
const env = { key: process.env.ZERNIO_API_KEY, base: process.env.ZERNIO_API_BASE }
let calls
/** Answers by method; a method that isn't listed fails the test. Nothing reaches the network. */
function zernio(answers) {
  calls = []
  globalThis.fetch = async (url, init) => {
    const u = new URL(url)
    calls.push({
      method: init.method, url: u.origin + u.pathname, key: init.headers["Idempotency-Key"] ?? null,
      body: init.body ? JSON.parse(init.body) : null,
    })
    assert.ok(answers[init.method], `unexpected ${init.method} ${u.pathname}`)
    const { status, body } = answers[init.method]
    return new Response(JSON.stringify(body), { status })
  }
}
const methods = () => calls.map((c) => c.method)
beforeEach(() => {
  process.env.ZERNIO_API_KEY = "test-key"
  delete process.env.ZERNIO_API_BASE
})
afterEach(() => {
  globalThis.fetch = realFetch
  for (const [name, value] of [["ZERNIO_API_KEY", env.key], ["ZERNIO_API_BASE", env.base]])
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
})

test("Google: a first reply and an update are the same single call, and a reply can be removed", async () => {
  zernio({ POST: ok(googleReview("New")) })
  for (const editing of [null, "Old"]) {
    const row = await sendReply(google(Boolean(editing)), "New", editing)
    assert.equal(row.reply_text, "New")
  }
  const call = { method: "POST", url: `https://api.zernio.com/v2/reviews/${encodeURIComponent(googleId)}/replies`, key: null, body: { text: "New" } }
  assert.deepEqual(calls, [call, call])

  zernio({ DELETE: ok(googleReview(null)) })
  assert.equal((await removeReply(google(true))).has_reply, false)
  assert.deepEqual(methods(), ["DELETE"])
  await assert.rejects(removeReply(google(false)), /no reply to remove/)
})

test("Facebook: a first reply is posted once, with a key that stays the same on a retry", async () => {
  zernio({ GET: ok(facebookReview()), POST: ok(facebookReview([comment("1020_1", "Thanks!")])) })
  const row = await sendReply(facebook(false), "Thanks!", null)
  assert.equal(row.reply_text, "Thanks!")
  await sendReply(facebook(false), "Thank you!", null)
  const posts = calls.filter((c) => c.method === "POST")
  assert.deepEqual(posts.map((c) => c.key), [`review-reply:${facebookId}`, `review-reply:${facebookId}`])
})

test("Facebook: an update edits the Page's latest top-level comment and never posts", async () => {
  const thread = [
    comment("1020_1", "First"),
    comment("1020_2", "Thank you"),
    comment("1020_3", "An answer further down", { parentId: "1020_2" }),
    comment("1020_4", "From the customer", { fromPage: false }),
  ]
  zernio({ GET: ok(facebookReview(thread)), PATCH: ok({ id: "x", platform: "facebook" }) })
  const row = await sendReply(facebook(true), "Thank you, Jordan", "Thank you")
  assert.deepEqual(methods(), ["GET", "PATCH"])
  assert.equal(calls[1].url, `https://api.zernio.com/v2/comments/${encodeURIComponent(`${FACEBOOK}:1020_3040:1020_2`)}`)
  assert.deepEqual(calls[1].body, { text: "Thank you, Jordan" })
  assert.deepEqual([row.has_reply, row.reply_text], [true, "Thank you, Jordan"])
})

test("Facebook: when the page was out of date nothing is sent, and the live review comes back", async () => {
  const cases = [
    // Our page had no reply, Facebook does: even if our database already knows about it.
    [facebookReview([comment("1020_1", "Written on Facebook")]), false, null, /already has a reply/],
    [facebookReview([comment("1020_1", "Written on Facebook")]), true, null, /already has a reply/],
    [facebookReview([comment("1020_1", "Newer")]), true, "Older", /has changed/],
    [facebookReview(), true, "Deleted there", /isn't on Facebook any more/],
  ]
  for (const [live, has, editing, words] of cases) {
    zernio({ GET: ok(live) })
    await assert.rejects(sendReply(facebook(has), "Mine", editing), (e) => {
      assert.ok(e instanceof ReplyChangedError)
      assert.match(reviewsProblem(e), words)
      assert.equal(e.row.reply_text, live.reply?.text ?? null)
      return true
    })
    assert.deepEqual(methods(), ["GET"])
  }
})

test("Facebook: an edit that landed after a timeout isn't sent again", async () => {
  zernio({ GET: ok(facebookReview([comment("1020_1", "New")])) })
  assert.equal((await sendReply(facebook(true), "New", "Old")).reply_text, "New")
  assert.deepEqual(methods(), ["GET"])
})

test("Facebook: a reply we can't find or can't edit is never replaced by a second one", async () => {
  zernio({ GET: ok({ ...facebookReview([comment("1020_1", "Old")]), replies: [] }) })
  await assert.rejects(sendReply(facebook(true), "New", "Old"), /Change it on Facebook/)
  assert.deepEqual(methods(), ["GET"])

  zernio({ GET: ok(facebookReview([comment("1020_1", "Old")])), PATCH: refused(403, "platform_api_error") })
  await assert.rejects(sendReply(facebook(true), "New", "Old"), /can only be changed there/)
  assert.deepEqual(methods(), ["GET", "PATCH"])

  zernio({ GET: refused(404, "resource_not_found") })
  await assert.rejects(sendReply(facebook(false), "New", null))
  assert.deepEqual(methods(), ["GET"])
})

test("Facebook: a second text within a day of a lost first try is refused with a clear message", async () => {
  zernio({ GET: ok(facebookReview()), POST: refused(422, "idempotency_key_reused") })
  await assert.rejects(sendReply(facebook(false), "Other words", null), (e) => {
    assert.match(reviewsProblem(e), /already sent to Facebook in the last 24 hours/)
    return true
  })
})

test("Facebook: removing is refused before any call", async () => {
  zernio({})
  await assert.rejects(removeReply(facebook(true)), /Delete it on Facebook/)
  assert.deepEqual(calls, [])
})

test("the card says what is true for each platform", () => {
  const g = replyRules("googlebusiness", true)
  assert.deepEqual([g.canRemove, g.removeHint, g.confirmTitle, g.confirmNote, g.confirmButton],
    [true, null, "Replace the public reply?", "The current reply is replaced.", "Replace reply"])
  assert.deepEqual([replyRules("googlebusiness", false).confirmTitle, replyRules("googlebusiness", false).confirmNote],
    ["Post this reply on Google?", null])

  const f = replyRules("facebook", true)
  assert.equal(f.canRemove, false)
  assert.match(f.removeHint, /delete it on Facebook/)
  for (const has of [true, false]) assert.doesNotMatch(JSON.stringify(replyRules("facebook", has)), /replace/i)
  assert.match(replyRules("facebook", false).confirmNote, /only be deleted on Facebook/)
})
