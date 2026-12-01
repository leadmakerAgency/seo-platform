import assert from "node:assert/strict"

import { checkWpConnection } from "../src/features/wp-connector/server"
import { syncConnection } from "../src/features/wp-connector/sync"
import type { SyncState } from "../src/features/wp-connector/sync-plan"
import type { Db } from "../src/lib/dataforseo/client"

/**
 * End-to-end check of the real health check and page sync (src/features/wp-connector/sync.ts)
 * against a real WordPress over HTTP, with an in-memory stand-in for the few database calls
 * they make (storage itself is covered by the SQL checks).
 *
 *   1. npx @wp-playground/cli@3.1.67 server --port=9400 --blueprint=wordpress-plugin/blueprints/e2e-sync.json
 *        --mount-dir <abs>/wordpress-plugin/leadmaker-connector /wordpress/wp-content/plugins/leadmaker-connector
 *      (no --login: its redirects are a Playground thing, see docs/plans/wp-connector/11)
 *   2. WP_CONNECTOR_ALLOW_LOCAL=1 npx tsx --conditions=react-server scripts/wp-connector-e2e-sync.ts
 */

const ID = "e2e00000-0000-4000-8000-000000000001"
const SECRET = "e2".repeat(32) // the TEST secret the blueprint stores

type Row = Record<string, unknown>
const connection: Row = {
  id: ID,
  client_id: "c",
  status: "connected",
  home_url: "http://127.0.0.1:9400",
  site_url: "http://127.0.0.1:9400",
  rest_url: "http://127.0.0.1:9400/wp-json/",
  ajax_url: "http://127.0.0.1:9400/wp-admin/admin-ajax.php",
  transport: null,
  scopes: ["content.read", "seo.write", "posts.write", "redirects.write", "schema.write"],
  detected: {},
  last_error: null,
}
const pages = new Map<number, Row>()
const calls: string[] = []

/** Just enough of the Supabase client for sync.ts and server.ts. */
function fakeDb(): Db {
  const table = (name: string) => {
    const filters: [string, string, unknown][] = []
    let range: [number, number] | null = null
    const rows = () => {
      const src =
        name === "wp_connections"
          ? [connection]
          : [...pages.values()].sort((a, b) => Number(a.wp_id) - Number(b.wp_id))
      return src.filter((r) =>
        filters.every(([op, col, v]) =>
          op === "eq" ? r[col] === v : op === "is" ? (r[col] ?? null) === v : true,
        ),
      )
    }
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), q),
      is: (c: string, v: unknown) => (filters.push(["is", c, v]), q),
      order: () => q,
      range: (a: number, b: number) => ((range = [a, b]), q),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: { data: Row[]; error: null }) => void) => {
        const all = rows()
        resolve({ data: range ? all.slice(range[0], range[1] + 1) : all, error: null })
      },
    }
    return q
  }
  const rpc = async (fn: string, a: Record<string, unknown>) => {
    calls.push(fn)
    switch (fn) {
      case "wp_connection_secret":
        return { data: SECRET, error: null }
      case "wp_merge_detected":
        connection.detected = JSON.parse(
          JSON.stringify({ ...(connection.detected as Row), ...(a.p as Row) }),
        )
        return { data: null, error: null }
      case "wp_set_status": {
        const p = (a.p ?? {}) as Row
        connection.status = a.p_status
        connection.last_error = a.p_status === "connected" ? null : a.p_error
        if (p.transport) connection.transport = p.transport
        if (Array.isArray(p.scopes)) connection.scopes = p.scopes
        return { data: null, error: null }
      }
      case "store_wp_pages": {
        const now = new Date().toISOString()
        for (const r of a.p_rows as Row[]) {
          pages.set(Number(r.id), {
            connection_id: a.p_connection_id,
            wp_id: r.id,
            type: r.type,
            status: r.status,
            title: r.title,
            seo_title: (r.seo as Row).title,
            seo_description: (r.seo as Row).description,
            seo_template: (r.seo as Row).template,
            focus_keyword: (r.seo as Row).focus_keyword,
            noindex: (r.seo as Row).noindex,
            is_front_page: r.is_front_page,
            is_posts_page: r.is_posts_page,
            in_menu: r.in_menu,
            word_count: r.word_count,
            builder: r.builder,
            password_protected: r.password_protected,
            issues: pages.get(Number(r.id))?.issues ?? [],
            synced_at: now,
            deleted_at: r.status === "trash" ? now : null,
          })
        }
        return { data: (a.p_rows as Row[]).length, error: null }
      }
      case "finish_wp_full_sync": {
        let n = 0
        for (const p of pages.values()) {
          if (p.deleted_at === null && String(p.synced_at) < String(a.p_started_at)) {
            p.deleted_at = new Date().toISOString()
            n++
          }
        }
        return { data: n, error: null }
      }
      case "set_wp_page_issues":
        for (const r of a.p_rows as { id: number; issues: string[] }[]) {
          const p = pages.get(r.id)
          if (p) p.issues = r.issues
        }
        return { data: (a.p_rows as unknown[]).length, error: null }
      default:
        throw new Error(`unexpected rpc ${fn}`)
    }
  }
  return { from: table, rpc } as unknown as Db
}

async function main() {
  assert.equal(process.env.WP_CONNECTOR_ALLOW_LOCAL, "1", "run with WP_CONNECTOR_ALLOW_LOCAL=1")
  const db = fakeDb()
  const sync = () => (connection.detected as { sync?: SyncState }).sync ?? {}

  const health = await checkWpConnection(db, ID)
  const site = (connection.detected as { site?: Record<string, unknown> }).site
  assert.ok(health.connected, `health: ${health.message}`)
  assert.equal(connection.transport, "rest")
  assert.equal(site?.blog_public, true)
  assert.equal((site?.counts as Record<string, number>).post, 261, "260 posts + Hello world")
  console.log("✔ health check: ping + site.info over REST, snapshot stored")

  // A budget of 2 requests: the full sync stops half-way and saves where it was.
  const first = await syncConnection(db, ID, { want: "full", maxRequests: 2 })
  assert.deepEqual([first.mode, first.requests, first.done, first.stored], ["full", 2, false, 200])
  assert.equal(sync().page, 3)
  assert.equal(sync().mode, "full")
  assert.equal(sync().running_at, undefined, "the lock is released")
  console.log("✔ full sync stops at its budget and saves its place (page 3)")

  const second = await syncConnection(db, ID, { want: "auto" })
  assert.ok(second.done && second.mode === "full", JSON.stringify(second))
  const live = [...pages.values()].filter((p) => p.deleted_at === null)
  // 261 posts + Home + draft page + the sample page + the privacy policy draft.
  assert.equal(live.length, sync().total)
  assert.ok(sync().last_full_at && !sync().page, JSON.stringify(sync()))
  console.log(`✔ the next run resumes and finishes: ${live.length} pages and posts`)

  const issues = (id: number) => pages.get(id)?.issues as string[]
  const byTitle = (t: string) => [...pages.values()].filter((p) => p.title === t)
  const same = byTitle("Same title")
  assert.equal(same.length, 3)
  assert.ok(
    same.every((p) => (p.issues as string[]).includes("duplicate_title")),
    `duplicate titles: ${JSON.stringify(same.map((p) => [p.title, p.status, p.issues]))}`,
  )
  const shortOnes = [...pages.values()].filter((p) => p.word_count === 2)
  assert.ok(
    shortOnes.length >= 26 &&
      shortOnes.every((p) => (p.issues as string[]).includes("thin_content")),
    "thin content",
  )
  const home = byTitle("Home")[0]
  assert.ok(home.is_front_page && !(home.issues as string[]).includes("thin_content"))
  assert.ok(
    (issues(Number(home.wp_id)) ?? []).includes("missing_description"),
    "no SEO plugin: no descriptions",
  )
  console.log(
    "✔ issues computed for the whole site (duplicates, thin content, missing descriptions)",
  )

  // The test site was just created, so everything is inside the 5-minute slack: an incremental
  // run re-reads it all here. It must still finish, delete nothing and change no issues.
  const before = pages.size
  const again = await syncConnection(db, ID, { want: "incremental", minGapMs: 0 })
  assert.ok(again.done && again.mode === "incremental", JSON.stringify(again))
  assert.deepEqual([again.deleted, again.issuesChanged, pages.size], [0, 0, before])
  console.log(
    `✔ incremental sync: ${again.stored} item(s) in ${again.requests} request(s), no deletions, no issue changes`,
  )

  assert.equal(
    await syncConnection(db, ID, { want: "auto" }).then((r) => r.ran),
    false,
    "nothing due right after",
  )
  console.log("✔ nothing due right after a sync")
  console.log(`rpc calls: ${[...new Set(calls)].join(", ")}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
