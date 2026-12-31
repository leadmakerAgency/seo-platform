import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { liveLinkKey, weekStart } from "@/features/backlinks/links/url"

const pairs = JSON.parse(readFileSync(new URL("./fixtures/live-urls.json", import.meta.url), "utf8"))

test("one key per live link, the same as the database's", () => {
  for (const [url, key] of pairs) assert.equal(liveLinkKey(url), key, url)
  assert.equal(liveLinkKey(null), null)
})

test("weeks start on Monday", () => {
  assert.equal(weekStart("2026-12-28"), "2026-12-28")
  assert.equal(weekStart("2026-12-31"), "2026-12-28")
  assert.equal(weekStart("2027-01-03"), "2026-12-28")
  assert.equal(weekStart("2027-01-04"), "2027-01-04")
})
