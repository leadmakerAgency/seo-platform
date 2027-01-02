import "server-only"

import { hasReportEmail } from "@/lib/env.server"
import { sendEmail } from "@/lib/messaging/email"
import type { AppRole } from "@/lib/roles"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { inviteEmail } from "./invite-email"
import { createInviteKey, inviteKeyValid, parseInviteToken } from "./invite-token"

/** A new invite link for this person. Any earlier link stops working. */
export async function createInviteLink(memberId: string, origin: string): Promise<string | null> {
  const { token, stored } = createInviteKey(memberId)
  const { error } = await createSupabaseAdminClient().auth.admin.updateUserById(memberId, {
    app_metadata: { invite: stored },
  })
  if (error) {
    console.error("[team] saving the invite failed", memberId, error.message)
    return null
  }
  return `${origin}/invite/${token}`
}

/** Once they're set up the link must not sign anyone in again. */
export async function clearInvite(memberId: string) {
  const { error } = await createSupabaseAdminClient().auth.admin.updateUserById(memberId, {
    app_metadata: { invite: null },
  })
  if (error) console.error("[team] clearing the invite failed", memberId, error.message)
}

/** Who a link belongs to, or null when it is wrong, replaced, used or out of date. */
export async function findInvite(token: string) {
  const parsed = parseInviteToken(token)
  if (!parsed || !hasSupabaseSecretKey()) return null
  const admin = createSupabaseAdminClient()
  const [{ data: auth }, { data: member }] = await Promise.all([
    admin.auth.admin.getUserById(parsed.memberId),
    admin.from("team_members").select("id, email, full_name, role, status").eq("id", parsed.memberId).maybeSingle(),
  ])
  if (!auth?.user || member?.status !== "invited") return null
  return inviteKeyValid(parsed.secret, auth.user.app_metadata?.invite) ? member : null
}

export type InviteMail = { emailed: boolean; note: string | null }

/** Emails the invite. Never throws: the admin always has the link to send by hand. */
export async function sendInviteEmail(v: {
  memberId: string
  name: string
  email: string
  role: AppRole
  inviter: { name: string; email: string }
  link: string
  origin: string
}): Promise<InviteMail> {
  if (!hasReportEmail()) {
    return { emailed: false, note: "Email isn't set up on this server, so nothing was sent. Send them the link yourself." }
  }
  try {
    await sendEmail({
      sender: "reports",
      fromName: "Shockwave by LeadMaker",
      to: v.email,
      replyTo: v.inviter.email,
      ...inviteEmail({ name: v.name, email: v.email, role: v.role, inviter: v.inviter.name, link: v.link, origin: v.origin }),
      ref: `lm-team-invite-${v.memberId}-${Date.now()}`,
    })
    return { emailed: true, note: null }
  } catch (error) {
    console.error("[team] invite email failed", v.memberId, error)
    return { emailed: false, note: "The email didn't go out. Send them the link yourself, or try again from their row." }
  }
}
