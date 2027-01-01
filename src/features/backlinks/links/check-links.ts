import "server-only"

import type { createSupabaseAdminClient } from "@/lib/supabase/admin"
import type { Json } from "@/lib/supabase/database.types"
import { openPage } from "../ai-search/fetcher"
import { opensForUs } from "../relevance"
import { siteKeyOf } from "../site-key"
import { judgeLink } from "./find-link"
import { hostOf } from "./paste"

/**
 * The link checker (plan 13, Phase 7): opens the links the team saved and reports what is there.
 * Free: no API, no AI. It never changes a link's status; a person decides when a page is gone.
 * Every request goes through the safe reader (ai-search/fetcher.ts).
 */

type Db = ReturnType<typeof createSupabaseAdminClient>
export type DueLink = { source: string; id: string; url: string; website: string | null; client_name: string }

/** The link can sit far down a long page, so more is read here than for a place check. */
const MAX_BYTES = 4_000_000
const AT_ONCE = 4
const GROUP = 12
/** The job runs every 15 minutes; it stops handing out work well before the next one starts. */
const BUDGET_MS = 4 * 60_000

/** Sites that don't allow automatic visits, also when a short link leads there. */
function refuse(host: string): boolean {
  const domain = siteKeyOf(`https://${host}`)?.domain
  return domain !== undefined && !opensForUs(domain)
}

/** Opens these links and saves what was seen. Returns how many were saved. */
export async function checkLinks(db: Db, due: DueLink[]): Promise<number> {
  const rows: Record<string, unknown>[] = []
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, due.length) }, async () => {
      while (i < due.length) {
        const link = due[i++]
        try {
          const page = await openPage(link.url, { maxBytes: MAX_BYTES, refuse })
          const r = judgeLink(page, { host: hostOf(link.website), name: link.client_name }, link.url)
          rows.push({
            source: link.source,
            id: link.id,
            url: link.url,
            page_state: r.pageState,
            link_state: r.linkState,
            indexable: r.indexable,
            final_url: r.finalUrl,
            note: r.note,
          })
        } catch (e) {
          // One odd page never stops the others; the job tries this link again in an hour.
          console.error("[link-check] couldn't read a page", e instanceof Error ? e.message : e)
        }
      }
    }),
  )
  if (!rows.length) return 0
  const { data, error } = await db.rpc("store_link_checks", { p_rows: rows as Json })
  if (error) throw new Error(error.message)
  return data ?? 0
}

let running = false

/** Checks the links that are due, in small groups, until none are left or the time is up. */
export async function processLinkChecks(db: Db): Promise<number> {
  if (running) return 0
  running = true
  const until = Date.now() + BUDGET_MS
  let done = 0
  try {
    while (Date.now() < until) {
      const { data, error } = await db.rpc("claim_link_checks", { p_limit: GROUP })
      if (error) throw new Error(error.message)
      if (!data.length) break
      done += await checkLinks(db, data)
    }
  } finally {
    running = false
  }
  return done
}
