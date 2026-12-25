import assert from "node:assert/strict"
import { test } from "node:test"

import { needsCheck, pickOurPost, RECHECK_OPEN_MS, sendIsUncertain, statusToStore } from "@/features/content/in-flight"
import { findOurWebhook, missingWebhookEvents, WEBHOOK_EVENTS } from "@/lib/zernio/client"

const NOW = Date.parse("2026-12-25T07:40:00Z")
const post = (over = {}) => ({ status: "publishing", zernio_post_id: "z1", scheduled_for: null, last_synced_at: "2026-12-24T16:37:50Z", ...over })

test("the real case: a publish-now post has no scheduled time and is checked all the same", () => {
  assert.equal(needsCheck(post(), NOW), true)
})

test("asked a moment ago: wait, sooner when the post is open", () => {
  const p = post({ last_synced_at: "2026-12-25T07:39:30Z" })
  assert.equal(needsCheck(p, NOW), false)
  assert.equal(needsCheck(p, NOW, RECHECK_OPEN_MS), true)
})

test("scheduled posts only once their time came", () => {
  assert.equal(needsCheck(post({ status: "scheduled", scheduled_for: "2026-12-26T00:00:00Z" }), NOW), false)
  assert.equal(needsCheck(post({ status: "scheduled", scheduled_for: "2026-12-25T07:30:00Z" }), NOW), true)
})

test("finished posts, drafts and posts Zernio never had aren't asked about", () => {
  for (const status of ["published", "partial", "failed", "draft", "cancelled"]) assert.equal(needsCheck(post({ status }), NOW), false)
  assert.equal(needsCheck(post({ zernio_post_id: null }), NOW), false)
})

test("waiting to try again is still publishing, never an editable scheduled post", () => {
  assert.equal(statusToStore("publishing", "scheduled"), "publishing")
  assert.equal(statusToStore("scheduled", "scheduled"), "scheduled")
  for (const s of ["published", "partial", "failed", "cancelled"]) assert.equal(statusToStore("publishing", s), s)
  assert.equal(statusToStore("publishing", null), null)
})

test("only answers without a clear no are looked up", () => {
  for (const s of [0, 409, 500, 502, 504]) assert.equal(sendIsUncertain(s), true)
  for (const s of [400, 401, 402, 403, 429]) assert.equal(sendIsUncertain(s), false)
})

test("a list from Zernio: only a post with our id counts", () => {
  const other = { _id: "a", status: "published", externalId: "someone-else" }
  assert.equal(pickOurPost([other], "ours"), null)
  assert.equal(pickOurPost([other, { _id: "b", status: "published", externalId: "ours" }], "ours")._id, "b")
  assert.equal(pickOurPost([{ _id: "c", status: "publishing", metadata: { content_post_id: "ours" } }], "ours")._id, "c")
  assert.equal(pickOurPost([{ _id: "d", status: "cancelled", externalId: "ours" }], "ours"), null)
  assert.equal(pickOurPost([{ _id: "old", status: "scheduled", externalId: "ours" }], "ours", "old"), null)
})

test("the webhook is found at an older address, and its missing events are named", () => {
  const url = "https://new.example.com/api/webhooks/zernio"
  const old = { _id: "w", name: "LeadMaker", url: "https://old.example.com/api/webhooks/zernio", events: ["account.connected"] }
  assert.equal(findOurWebhook([{ _id: "x", name: "Other", url: "https://old.example.com/api/webhooks/zernio" }], url), null)
  assert.equal(findOurWebhook([old], url)._id, "w")
  assert.equal(findOurWebhook([old, { ...old, _id: "exact", url }], url)._id, "exact")
  assert.ok(missingWebhookEvents(old).includes("post.published"))
  assert.deepEqual(missingWebhookEvents({ ...old, events: [...WEBHOOK_EVENTS] }), [])
})
