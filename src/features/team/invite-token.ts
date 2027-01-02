import { createHash, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * The key inside a team invite link (`/invite/<member id>.<secret>`). Supabase's own one-time
 * links last an hour or so and a mail scanner that opens one uses it up, so an emailed invite
 * carries our key instead and the Supabase sign-in is only made when the person presses the
 * button. Only the key's hash is kept, in the auth user's app_metadata (service role writes it).
 */
export const INVITE_DAYS = 7

export type StoredInvite = { hash: string; expires: string }

const hashOf = (secret: string) => createHash("sha256").update(secret).digest("hex")

export function createInviteKey(memberId: string, now = new Date()): { token: string; stored: StoredInvite } {
  const secret = randomBytes(32).toString("base64url")
  const expires = new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString()
  return { token: `${memberId}.${secret}`, stored: { hash: hashOf(secret), expires } }
}

export function parseInviteToken(token: string): { memberId: string; secret: string } | null {
  const m = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/.exec(token)
  return m ? { memberId: m[1], secret: m[2] } : null
}

/** True when the key matches the one kept for this person and hasn't run out. */
export function inviteKeyValid(secret: string, stored: unknown, now = new Date()): boolean {
  if (!stored || typeof stored !== "object") return false
  const { hash, expires } = stored as Partial<StoredInvite>
  if (typeof hash !== "string" || typeof expires !== "string" || !/^[0-9a-f]{64}$/.test(hash)) return false
  if (!(Date.parse(expires) > now.getTime())) return false
  return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(hashOf(secret), "hex"))
}
