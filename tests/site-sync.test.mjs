import assert from "node:assert/strict"
import { test } from "node:test"

import { askFirst, confirmedMiss, decideGit, decidePost, isHidden, linksTo, readStory, tooManyAtOnce } from "@/features/content/site-sync/decide"

const A = "a".repeat(40)
const B = "b".repeat(40)
const C = "c".repeat(40)
const post = (id, over = {}) => ({ id, path: `blog/${id}.md`, blob: A, seen: null, state: "published", busy: false, ...over })
const files = (o) => new Map(Object.entries(o))
const kinds = (articles, f) => decideGit(articles, files(f)).map((v) => (v.path && v.kind !== "look" ? `${v.kind} ${v.path}` : v.kind))

test("untouched", () => assert.deepEqual(kinds([post("x")], { "blog/x.md": A }), ["same"]))

test("the real case: two posts deleted in one commit, the folder is empty", () => {
  assert.deepEqual(kinds([post("title-test"), post("test", { blob: B })], {}), ["missing blog/title-test.md", "missing blog/test.md"])
})

test("edited on the site is looked at once", () => {
  assert.deepEqual(decideGit([post("x")], files({ "blog/x.md": B })), [{ id: "x", kind: "look", path: "blog/x.md", blob: B }])
  assert.deepEqual(kinds([post("x", { seen: B })], { "blog/x.md": B }), ["same"])
  assert.deepEqual(kinds([post("x", { seen: B })], { "blog/x.md": C }), ["look"])
})

test("renamed without changes", () => assert.deepEqual(kinds([post("x")], { "blog/new-name.md": A }), ["moved blog/new-name.md"]))

test("a file that belongs to another article isn't taken for a rename", () => {
  assert.deepEqual(kinds([post("x"), post("y")], { "blog/y.md": A }), ["missing blog/x.md", "same"])
})

test("two copies of the same text: each new name is used once", () => {
  assert.deepEqual(kinds([post("x"), post("y")], { "blog/z.md": A }), ["moved blog/z.md", "missing blog/y.md"])
})

test("being sent right now", () => assert.deepEqual(kinds([post("x", { busy: true })], {}), ["busy"]))

test("a removed article comes back", () => {
  const gone = post("x", { state: "deleted" })
  assert.deepEqual(kinds([gone], {}), ["same"])
  assert.deepEqual(kinds([gone], { "blog/x.md": A }), ["back blog/x.md"])
  assert.deepEqual(kinds([gone], { "blog/elsewhere.md": A }), ["back blog/elsewhere.md"])
})

test("a new post at the old address is not ours", () => {
  assert.deepEqual(kinds([post("x", { state: "deleted" })], { "blog/x.md": B }), ["same"])
})

test("a hidden article is read again when its file changes, and can be deleted later", () => {
  const hidden = post("x", { state: "hidden", seen: B })
  assert.deepEqual(kinds([hidden], { "blog/x.md": B }), ["same"])
  assert.deepEqual(kinds([hidden], { "blog/x.md": A }), ["look"])
  assert.deepEqual(kinds([hidden], {}), ["missing blog/x.md"])
})

test("what the commit says about a missing file", () => {
  const p = "blog/x.md"
  assert.deepEqual(readStory(p, { file: { status: "removed", filename: p, previous: null } }), { kind: "gone" })
  assert.deepEqual(readStory(p, { file: { status: "renamed", filename: "blog/y.md", previous: p } }), { kind: "moved", path: "blog/y.md" })
  assert.deepEqual(readStory(p, { file: { status: "modified", filename: p, previous: null } }), { kind: "unclear" })
  assert.deepEqual(readStory(p, { file: null }), { kind: "unclear" })
  assert.deepEqual(readStory(p, null), { kind: "unclear" })
})

test("many at once asks first; one or two don't", () => {
  assert.equal(tooManyAtOnce(1, 1), false)
  assert.equal(tooManyAtOnce(2, 2), false)
  assert.equal(tooManyAtOnce(3, 4), true)
  assert.equal(tooManyAtOnce(3, 6), true)
  assert.equal(tooManyAtOnce(3, 7), false)
  assert.equal(tooManyAtOnce(40, 40), true)
  assert.equal(tooManyAtOnce(9, 100), false)
  assert.equal(tooManyAtOnce(10, 100), true)
})

test("the question stays until it's answered or the articles are back", () => {
  const base = { published: 4, confirmed: false }
  // Three vanish: asked, nothing removed.
  assert.deepEqual(askFirst({ ...base, gone: ["a", "b", "c"], read: ["a", "b", "c", "d"], pending: [] }), { ask: ["a", "b", "c"], remove: [], pending: ["a", "b", "c"] })
  // One comes back: the other two are still a question, not a removal.
  assert.deepEqual(askFirst({ ...base, gone: ["a", "b"], read: ["a", "b", "c", "d"], pending: ["a", "b", "c"] }), { ask: ["a", "b"], remove: [], pending: ["a", "b"] })
  // All back.
  assert.deepEqual(askFirst({ ...base, gone: [], read: ["a", "b", "c", "d"], pending: ["a", "b"] }), { ask: [], remove: [], pending: [] })
  // A check of one article doesn't clear or skip the question.
  assert.deepEqual(askFirst({ ...base, gone: [], read: ["d"], pending: ["a", "b"] }), { ask: [], remove: [], pending: ["a", "b"] })
  assert.deepEqual(askFirst({ ...base, gone: ["d"], read: ["d"], pending: ["a", "b"] }), { ask: ["d"], remove: [], pending: ["a", "b", "d"] })
  // Yes, remove them.
  assert.deepEqual(askFirst({ ...base, confirmed: true, gone: ["a", "b"], read: ["a", "b", "c", "d"], pending: ["a", "b"] }), { ask: [], remove: ["a", "b"], pending: [] })
  // One ordinary deletion.
  assert.deepEqual(askFirst({ ...base, gone: ["a"], read: ["a", "b", "c", "d"], pending: [] }), { ask: [], remove: ["a"], pending: [] })
})

test("the draft switch of the site", () => {
  const draft = { name: "draft", invert: false }
  const published = { name: "published", invert: true }
  assert.equal(isHidden({ draft: true }, draft), true)
  assert.equal(isHidden({ draft: "true" }, draft), true)
  assert.equal(isHidden({ draft: false }, draft), false)
  assert.equal(isHidden({}, draft), false)
  assert.equal(isHidden({ published: false }, published), true)
  assert.equal(isHidden({ published: true }, published), false)
  assert.equal(isHidden({}, published), false)
  assert.equal(isHidden({ draft: true }, null), false)
})

test("WordPress statuses", () => {
  assert.equal(decidePost({ found: false }), "gone")
  assert.equal(decidePost({ found: true, status: "trash" }), "gone")
  assert.equal(decidePost({ found: true, status: "publish" }), "live")
  assert.equal(decidePost({ found: true, status: "private" }), "hidden")
  assert.equal(decidePost({ found: true, status: "draft" }), "hidden")
  assert.equal(decidePost({ found: true, status: "future" }), null)
  assert.equal(decidePost({ found: true, status: null }), null)
})

test("one 'not found' from Zernio isn't enough", () => {
  const now = Date.parse("2026-12-17T12:00:00Z")
  assert.equal(confirmedMiss(0, null, now), false)
  assert.equal(confirmedMiss(1, "2026-12-17T11:55:00Z", now), false)
  assert.equal(confirmedMiss(1, "2026-12-17T11:45:00Z", now), true)
})

test("posts that link to a removed article", () => {
  const url = "https://www.example.com/blog/one/"
  assert.equal(linksTo("Read it: https://example.com/blog/one", url), true)
  assert.equal(linksTo("Read it: https://www.example.com/blog/one/.", url), true)
  assert.equal(linksTo("https://www.example.com/blog/one/?utm_source=x", url), true)
  assert.equal(linksTo('{"ctaUrl":"https://www.example.com/blog/one/"}', url), true)
  assert.equal(linksTo("https://example.com/blog/one-more", url), false)
  assert.equal(linksTo("https://example.com/blog/one/two", url), false)
  assert.equal(linksTo("https://example.com/", "https://example.com/"), false)
})
