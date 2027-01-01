import assert from "node:assert/strict"
import { test } from "node:test"

import {
  aimFor,
  anchorIn,
  articleWords,
  cleanText,
  clip,
  copied,
  lengthProblem,
  nearCopy,
  needsQuestion,
  newNumbers,
  riskyWords,
  typeGuide,
  withLink,
  wordCount,
  wordRange,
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
  assert.match(withLink("Hi", "not there", "https://acme.com/a").html, /<p><a href="https:\/\/acme.com\/a">/)
  // No words to link: a site without links gets the text alone.
  for (const none of [null, " "]) assert.deepEqual(withLink("Hi", none, "https://acme.com/a"), { html: "<p>Hi</p>", plain: "Hi" })
  // The author box: the address stands right under its line.
  const bio = "A text.\n\nAbout the author: Acme makes soap. See its soap guide."
  assert.match(withLink(bio, "soap guide", "https://acme.com/a").html, /^<p>A text\.<\/p><p>About.*<a href="https:\/\/acme\.com\/a">soap guide<\/a>\.<\/p>$/)
  assert.equal(withLink(bio, "soap guide", "https://acme.com/a").plain, `${bio}\n\nhttps://acme.com/a`)
  for (const bad of ["javascript:alert(1)", 'https://a.com/"onclick="x', null])
    assert.deepEqual(withLink("Hi", "Hi", bad), { html: "<p>Hi</p>", plain: "Hi" })
})

test("the site's own length is read from its rules", () => {
  const r = (s) => wordRange(s) && [wordRange(s).min, wordRange(s).max]
  assert.deepEqual(r("Original articles of at least 1,200 words, never published elsewhere."), [1200, null])
  assert.deepEqual(r("Original articles of 1,000 words or more about outsourcing."), [1000, null])
  assert.deepEqual(r("Original ideas, 800 to 1,200 words in British English."), [800, 1200])
  assert.deepEqual(r("Practical articles of 1,200 – 1,800 words"), [1200, 1800])
  assert.deepEqual(r("Articles of about 1,000 words."), [900, 1150])
  assert.deepEqual(r("1000+ words"), [1000, null])
  assert.deepEqual(r("No more than 700 words"), [null, 700])
  assert.deepEqual(r("A bio of 50 words. Articles of 400 to 750 words or videos of 2 to 3 minutes."), [400, 750])
  for (const none of [null, "", "Once a week at most.", "A 50 word bio", "900 to 600 words"]) assert.equal(wordRange(none), null)
})

test("an article is asked for at the site's length, and a wrong length is shown", () => {
  for (const range of [{ min: 1200, max: null }, { min: 800, max: 1200 }, { min: null, max: 700 }, { min: 1200, max: 1800 }]) {
    const { from, to, aim } = aimFor(range)
    assert.ok(from <= aim && aim <= to && aim >= (range.min ?? 0) && aim <= (range.max ?? 9999), JSON.stringify(range))
  }
  assert.match(typeGuide("guest_article", { min: 1200, max: null }), /1,200 to 1,800 words, because this site asks for at least 1,200 words \(aim for 1,620\).*5 to 7 sections/)
  assert.doesNotMatch(typeGuide("blog_submission", { min: 1000, max: null }), /350 to|short article/)
  assert.match(typeGuide("guest_article", null), /450 to 650 words/)
  assert.equal(typeGuide("blog_sharing", { min: 1200, max: null }), typeGuide("blog_sharing", null))
  assert.equal(wordCount("Two words, - and 3 more"), 5)
  assert.equal(articleWords("Three small words.\n\nAbout the author: Acme makes soap."), 3)
  assert.equal(articleWords("About the author\n\nThree small words."), 6)
  assert.equal(lengthProblem("one two", { min: 1200, max: null }), "The article has 2 words, and the site asks for at least 1,200 words.")
  assert.equal(lengthProblem("word ".repeat(900), { min: 800, max: 1200 }), null)
  assert.equal(lengthProblem("one two", null), null)
})

test("a note is never cut inside a word", () => {
  assert.equal(clip("Short  note.", 40), "Short note.")
  assert.equal(clip("Ask the editor first. Then send the whole article by email.", 38), "Ask the editor first.")
  assert.equal(clip("Ask the editor whether they still take articles", 30), "Ask the editor whether they…")
})

test("an answer needs its question", () => {
  assert.equal(needsQuestion({ type: "qa_submission", brief: " " }), true)
  assert.equal(needsQuestion({ type: "qa_submission", brief: "How long?" }), false)
  assert.equal(needsQuestion({ type: "blog_sharing", brief: null }), false)
})
