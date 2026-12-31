import assert from "node:assert/strict"
import { test } from "node:test"

import { badBatches, MAX_BAD_BATCHES } from "@/features/backlinks/outage"
import { readOrganic } from "@/lib/dataforseo/serp-live"

const run = (batches) => batches.reduce((bad, b) => badBatches(bad, b), 0)

test("two batches in a row without a live answer mean DataForSEO is down", () => {
  assert.equal(run([["failed", "failed"], ["failed", "failed"]]), MAX_BAD_BATCHES)
})

test("one live answer starts the count again", () => {
  assert.equal(run([["failed", "failed"], ["failed", "answered"]]), 0)
  assert.equal(run([["failed", "failed"], ["answered", "failed"], ["failed"]]), 1)
})

test("saved searches neither hide an outage nor count as one", () => {
  assert.equal(run([["cached", "cached"], ["cached"]]), 0)
  assert.equal(run([["failed"], ["cached", "cached"], ["cached", "failed"]]), MAX_BAD_BATCHES)
})

test("results whose site can't be told are counted, not passed off as an empty page", () => {
  const hidden = { type: "organic", url: "https://www.google.com/goto?url=abc", domain: "www.google.com" }
  assert.deepEqual(readOrganic([hidden, hidden]), { items: [], competitors: [], dropped: 2 })
  const mixed = readOrganic([hidden, { type: "organic", url: "https://example.org/directory", domain: "example.org", rank_group: 2 }])
  assert.equal(mixed.dropped, 1)
  assert.equal(mixed.items[0].url, "https://example.org/directory")
  assert.deepEqual(readOrganic(null), { items: [], competitors: [], dropped: 0 })
})
