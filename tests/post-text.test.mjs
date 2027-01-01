import assert from "node:assert/strict"
import { test } from "node:test"

import {
  anchorIn,
  cleanText,
  copied,
  nearCopy,
  needsQuestion,
  newNumbers,
  riskyWords,
  withLink,
} from "@/features/backlinks/links/post-text"

const A = "Turmeric soap can leave a light stain on white towels, so rinse well and use a dark cloth for the first few days."
const B = "People with dry skin often do better with a short wash and a plain moisturiser right after they step out of the shower."

test("a near copy is found, different wording isn't", () => {
  assert.equal(copied(A, A), 1)
  assert.equal(copied(A, B), 0)
  assert.equal(copied("Too short", A), 0)
  assert.equal(nearCopy(`${A} ${B}`, [{ text: B, n: 1 }, { text: `${A} Extra words here.`, n: 2 }]).n, 1)
  assert.equal(nearCopy(A, [{ text: B }]), null)
  // Case, punctuation and accents in composed form don't hide a copy.
  assert.equal(copied(A.toUpperCase().replace(/,/g, ""), A), 1)
})

test("numbers that no source has are shown, small counts aren't", () => {
  const src = ["Open since 1998. Plans from $1,200 a year, ages 66 to 80."]
  assert.deepEqual(newNumbers("Since 1998, 3 tips for ages 66 to 80 and $1200.", src), [])
  assert.deepEqual(newNumbers("Save 30% and live to 85. Only $5!", src), ["30%", "85", "$5"])
  assert.deepEqual(newNumbers("In 2.5 hours. 85, yes 85.", ["It takes 2.5 hours"]), ["85"])
})

test("risky promises are shown", () => {
  assert.deepEqual(riskyWords("Guaranteed approval at the lowest price. A miracle!"), ["guaranteed", "lowest price", "miracle"])
  assert.deepEqual(riskyWords("It depends on your case. Secure and accurate."), [])
})

test("an AI text has no placeholders, addresses, markdown or long dashes", () => {
  const t = cleanText("## Why rinse\r\nHello [Name] , read **this** [guide](https://acme.com/a) — it helps.\n\n\n\nMore: https://acme.com/a", "https://acme.com/a")
  assert.equal(t, "Why rinse\nHello, read this guide, it helps.\n\nMore:")
  assert.equal(cleanText("A well-known 66–80 range", null), "A well-known 66–80 range")
})

test("the words to link must stand in the text", () => {
  assert.equal(anchorIn("Read our Sun Care Guide today", "sun care  guide"), "Sun Care Guide")
  assert.equal(anchorIn("Read our guide", "best soap"), null)
  assert.equal(anchorIn("x", null), null)
})

test("copying with the link works for rich and plain boxes and can't inject", () => {
  const r = withLink("Read our guide <now>.\n\nBye & thanks", "our guide", "https://acme.com/a?x=1&y=2")
  assert.equal(r.html, '<p>Read <a href="https://acme.com/a?x=1&amp;y=2">our guide</a> &lt;now&gt;.</p><p>Bye &amp; thanks</p>')
  assert.equal(r.plain, "Read our guide <now>.\n\nBye & thanks\n\nhttps://acme.com/a?x=1&y=2")
  assert.match(withLink("Hi", null, "https://acme.com/a").html, /<p><a href="https:\/\/acme.com\/a">/)
  for (const bad of ["javascript:alert(1)", 'https://a.com/"onclick="x', null])
    assert.deepEqual(withLink("Hi", "Hi", bad), { html: "<p>Hi</p>", plain: "Hi" })
})

test("an answer needs its question", () => {
  assert.equal(needsQuestion({ type: "qa_submission", brief: " " }), true)
  assert.equal(needsQuestion({ type: "qa_submission", brief: "How long?" }), false)
  assert.equal(needsQuestion({ type: "blog_sharing", brief: null }), false)
})
