import "server-only"

import { after } from "next/server"

import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { runKeywordPlacement } from "./scan"

/**
 * Does this client's (or everyone's) waiting placement work right after the response, so nobody waits for the
 * job's next call: a saved article is matched, a new keyword is looked up in the stored pages.
 * `read` also reads the site (for "Scan now"); without it only a few seconds are used.
 */
export function placementSoon(clientId?: string, { read = false } = {}) {
  if (!hasSupabaseSecretKey()) return
  after(async () => {
    try {
      // Below 15 seconds no site is read, only stored text is matched.
      await runKeywordPlacement(createSupabaseAdminClient() as unknown as Db, read ? 240_000 : 14_000, clientId)
    } catch (e) {
      console.error("[keyword-placement] could not run", e)
    }
  })
}
