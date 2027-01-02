import assert from "node:assert/strict"
import { test } from "node:test"

import { inviteEmail } from "@/features/team/invite-email"
import { createInviteKey, inviteKeyValid, parseInviteToken } from "@/features/team/invite-token"

const id = "44a6e59c-0239-49c2-9cc6-d51c2ed3b7bc"
const now = new Date("2027-01-02T10:00:00Z")
const day = (n) => new Date(now.getTime() + n * 86_400_000)

test("an invite key works for 7 days and only for its own link", () => {
  const { token, stored } = createInviteKey(id, now)
  const parsed = parseInviteToken(token)
  assert.equal(parsed.memberId, id)
  assert.ok(!JSON.stringify(stored).includes(parsed.secret), "the secret itself is never kept")
  assert.equal(inviteKeyValid(parsed.secret, stored, day(6.9)), true)
  assert.equal(inviteKeyValid(parsed.secret, stored, day(7)), false)
  const newer = createInviteKey(id, now)
  assert.equal(inviteKeyValid(parsed.secret, newer.stored, now), false, "a newer invite replaces it")
})

test("anything else is refused", () => {
  const { token, stored } = createInviteKey(id, now)
  const { secret } = parseInviteToken(token)
  for (const bad of ["", id, `${id}.`, `${id}.short`, `x.${secret}`, `${token}x`, `${token}/..`]) assert.equal(parseInviteToken(bad), null)
  for (const bad of [null, undefined, "x", {}, { hash: stored.hash }, { hash: "zz", expires: stored.expires }, { ...stored, expires: "soon" }])
    assert.equal(inviteKeyValid(secret, bad, now), false)
})

test("the email names the person, the role and the link, and escapes what people typed", () => {
  const link = `https://app.example.com/invite/${createInviteKey(id, now).token}`
  const mail = inviteEmail({ name: "Jo <b>X</b>", email: "jo@example.com", role: "va", inviter: "A & B", link, origin: "https://app.example.com" })
  assert.equal(mail.subject, "You've been invited to Shockwave")
  for (const part of [mail.text, mail.html]) {
    assert.ok(part.includes(link))
    assert.ok(part.includes("jo@example.com") && part.includes("VA"))
    assert.ok(!/supabase/i.test(part))
  }
  assert.ok(mail.html.includes("A &amp; B from LeadMaker"))
  const sneaky = inviteEmail({ name: "<script>x</script>", email: "jo@example.com", role: "va", inviter: "", link, origin: "https://app.example.com" })
  assert.ok(!sneaky.html.includes("<script"))
  assert.ok(sneaky.text.includes("The LeadMaker team invited you"))
})
