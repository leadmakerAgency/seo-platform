import "server-only"

import { hasZernioApiKey } from "@/lib/env.server"
import { deleteAccount, deleteProfile } from "@/lib/zernio/client"

import type { Db } from "./sync"

/**
 * Stops Zernio billing for a client: disconnects every account, deletes the Zernio profile and
 * our row. Required before a client can be deleted (zernio_profiles references clients with ON
 * DELETE RESTRICT). Throws when Zernio refuses; a client without a profile is a no-op.
 */
export async function offboardZernio(db: Db, clientId: string): Promise<{ accounts: number; profile: boolean }> {
  const { data: profile } = await db
    .from("zernio_profiles")
    .select("zernio_profile_id")
    .eq("client_id", clientId)
    .maybeSingle()
  if (!profile) return { accounts: 0, profile: false }
  if (!hasZernioApiKey()) throw new Error("Zernio isn't set up yet. An admin needs to add ZERNIO_API_KEY.")

  const { data: accounts } = await db
    .from("social_accounts")
    .select("zernio_account_id")
    .eq("client_id", clientId)
    .neq("status", "removed")
  for (const a of accounts ?? []) await deleteAccount(a.zernio_account_id)
  await deleteProfile(profile.zernio_profile_id)
  const { error } = await db.from("zernio_profiles").delete().eq("client_id", clientId)
  if (error) throw new Error(`Couldn't remove the Zernio profile row: ${error.message}`)
  return { accounts: accounts?.length ?? 0, profile: true }
}
