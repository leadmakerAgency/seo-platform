import "server-only"

import { offboardZernio } from "@/features/connections/offboard"
import type { Db } from "@/features/connections/sync"
import { tellSiteToDisconnect } from "@/features/wp-connector/server"
import type { Db as DfsDb } from "@/lib/dataforseo/client"

/**
 * The real delete of a client marked "being deleted" (docs/plans/client-delete.md). In order:
 * Zernio (accounts, then the profile: it bills while it exists), the LeadMaker Connector (asked
 * to forget its secret, best effort), the stored files, then delete_client in the database
 * (Vault secrets, tasks only for this client, the client row and its 73 cascading tables).
 * A failure before the last step leaves the client hidden and is tried again in 20 hours.
 */

export type PurgeResult = { id: string; name: string; ok: boolean; error?: string }

const message = (error: unknown) =>
  (error instanceof Error ? error.message : typeof error === "string" ? error : "Failed.").slice(0, 1000)

/** Claims due deletes (or the one with `id`) and purges them one by one. */
export async function purgeDueClients(db: Db, opts: { limit?: number; id?: string } = {}): Promise<PurgeResult[]> {
  const { data: claimed, error } = await db.rpc("client_purge_claim", {
    p_limit: opts.limit ?? 2,
    ...(opts.id ? { p_id: opts.id } : {}),
  })
  if (error) throw new Error(`Couldn't claim deletes: ${error.message}`)
  const results: PurgeResult[] = []
  for (const r of claimed ?? []) results.push(await purgeOne(db, r))
  return results
}

async function purgeOne(db: Db, r: { id: string; client_id: string; name: string }): Promise<PurgeResult> {
  try {
    await offboardZernio(db, r.client_id)

    const { data: sites } = await db
      .from("wp_connections")
      .select("id")
      .eq("client_id", r.client_id)
      .neq("status", "removed")
    for (const s of sites ?? []) {
      await tellSiteToDisconnect(db as unknown as DfsDb, s.id).catch(() => false)
    }

    const kept = await deleteFiles(db, r.client_id)
    await db.from("deleted_clients").update({ kept_files: kept }).eq("id", r.id)

    const { error } = await db.rpc("delete_client", { p_id: r.id })
    if (error) throw new Error(error.message)
    return { id: r.id, name: r.name, ok: true }
  } catch (error) {
    const text = message(error)
    console.error("[client-delete] purge failed", r.id, text)
    await db.rpc("client_purge_failed", { p_id: r.id, p_error: text })
    return { id: r.id, name: r.name, ok: false, error: text }
  }
}

/** Removes the client's files from storage; returns the ones kept ("bucket/path"). */
async function deleteFiles(db: Db, clientId: string): Promise<string[]> {
  const { data, error } = await db.rpc("client_storage_paths", { p_client_id: clientId })
  if (error) throw new Error(`Couldn't list the files: ${error.message}`)
  const kept: string[] = []
  const byBucket = new Map<string, string[]>()
  for (const f of data ?? []) {
    if (f.keep) {
      kept.push(`${f.bucket}/${f.path}`)
      continue
    }
    byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path])
  }
  for (const [bucket, paths] of byBucket) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error: removeError } = await db.storage.from(bucket).remove(paths.slice(i, i + 100))
      if (removeError) throw new Error(`Couldn't delete files in ${bucket}: ${removeError.message}`)
    }
  }
  return kept
}
