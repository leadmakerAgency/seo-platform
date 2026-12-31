// The whole review step with a pretend database, a pretend Claude and no network.
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"

process.env.ANTHROPIC_API_KEY = "test"
delete process.env.DATAFORSEO_LOGIN
delete process.env.DATAFORSEO_PASSWORD

const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/ai/claude")
      return js("export class ClaudeError extends Error {}\nexport const claudeJson = (db, o) => globalThis.pretend.claude(o)")
    if (specifier === "./ai-search/fetcher")
      return js("export const fetchMany = async (items, urlOf) => new Map(items.map((i) => [i, globalThis.pretend.page(urlOf(i))]))")
    if (specifier === "./strength") return js("export const runStrengthCheck = async () => ({ checked: 0 })")
    return next(specifier, context)
  },
})
const { applyShortlist } = await import("@/features/backlinks/shortlist")

const brief = {
  version: 1, reach: ["national"], buyer: ["b2b"], offering: ["services"], audience: "Owners of small companies",
  core_topics: ["lead generation"], adjacent_topics: ["crm"], trusted_sites: [], exclude_terms: ["casino"],
  site_types: ["directories", "communities", "niche_blogs"], notes: "",
}
const ctx = { clientId: "c", clientName: "Client", domain: "client.example", services: [], industry: "Lead Generation", places: [{ label: "Philippines", countryIso: "PH" }], matchText: "" }

function opp(site, over = {}) {
  return {
    id: site, status: "reserve", filter_reason: null, found_title: `${site} lead generation`, found_snippet: "", found_url: `https://${site}/`,
    best_position: 3, is_local: false, target_ids: [],
    directory: { site_key: site, domain: site, rank_target: site, name: site, type: "directory", authority: over.authority ?? 20, spam_score: over.spam ?? 0, authority_checked_at: null },
    ...over.row,
  }
}
const space = (name) => ({
  space: { key: `reddit.com/r/${name}`, name: `r/${name}`, url: `https://www.reddit.com/r/${name}/` },
  sk: { siteKey: "reddit.com", domain: "reddit.com", host: "reddit.com", rankTarget: "reddit.com" },
  title: `${name} on Reddit`, snippet: "", url: `https://www.reddit.com/r/${name}/`, bestPosition: 2, queries: ["lead generation subreddit"], targetIds: [],
})

async function run({ rows, spaces = [], weekly = [], hits = [], claude, page = () => ({ status: "blocked" }), kind = "discover" }) {
  const calls = { apply: [], store: [], prompts: [] }
  globalThis.pretend = {
    page,
    claude: async ({ prompt }) => {
      calls.prompts.push(prompt)
      const list = [...prompt.matchAll(/^\{"id":.*$/gm)].map((m) => JSON.parse(m[0]))
      return {
        reviews: list.map((c) => ({
          id: c.id, match: "T1", fit: 5, country_fit: 5, verdict: "keep", links: "onetime", what_to_do: "submit_listing",
          post_types: [], post_verdict: null, doable: 3, name: c.site, reason: "Matches lead generation", ...claude(c.topic_place ?? c.site),
        })),
      }
    },
  }
  const tables = {
    backlink_opportunities: rows, backlink_post_sites: weekly, backlink_opportunity_hits: hits,
    backlink_footprints: [{ id: "w", links: "weekly" }, { id: "o", links: "onetime" }],
  }
  const db = {
    from(table) {
      const filters = {}
      const q = new Proxy({}, {
        get: (_, key) => {
          if (key === "then") {
            // Only the main list and the client's weekly sites; rejected sites and basics are empty.
            const data = filters.status || filters.source === "core" || filters.is_core ? [] : (tables[table] ?? [])
            return (ok) => ok({ data, error: null })
          }
          return (col, value) => {
            if (key === "eq") filters[col] = value
            return q
          }
        },
      })
      return q
    },
    async rpc(name, args) {
      if (name === "dfs_apply_shortlist") {
        calls.apply.push(...args.p_items)
        return { data: { review: 1, more: 1, hidden: 1 }, error: null }
      }
      if (name === "store_post_sites") {
        calls.store.push(...args.p_items)
        return { data: { new: 1, suggested: 1, more: 0, hidden: 0 }, error: null }
      }
      return { data: null, error: null }
    },
  }
  const result = await applyShortlist(db, { id: "run", client_id: "c", kind, created_by: null }, brief, ctx, spaces)
  const by = (list, key) => Object.fromEntries(list.map((i) => [key(i), i]))
  return { result, calls, apply: by(calls.apply, (i) => i.id), store: by(calls.store, (i) => i.space_key || i.site_key) }
}

test("one run fills both lists, and only with sites that match the setup", async () => {
  const answers = {
    "good.example": {},
    "famous.example": { match: null, fit: 5 },
    "uslist.example": { country_fit: 1 },
    "rival.example": { verdict: "competitor" },
    "forum.example": { links: "weekly", what_to_do: null, post_types: ["community_post"], post_verdict: "post_here" },
    "blog.example": { links: "both", post_types: ["guest_article"], post_verdict: "post_here", fit: 4 },
    "r/leads": { links: "weekly", post_types: ["community_post"], post_verdict: "post_here" },
    "r/cooking": { links: "weekly", match: null, fit: 1, post_verdict: "avoid" },
  }
  const { result, apply, store } = await run({
    rows: [
      ...["good", "uslist", "rival", "forum", "blog"].map((n) => opp(`${n}.example`)),
      opp("famous.example", { authority: 95 }),
      opp("bad.example", { row: { found_snippet: "Best casino links" } }),
    ],
    spaces: [space("leads"), space("cooking")],
    claude: (s) => answers[s],
  })
  assert.equal(result.ai, "used")
  // One-time
  assert.equal(apply["good.example"].shortlist_rank, 1)
  assert.equal(apply["good.example"].what_to_do, "submit_listing")
  assert.equal(apply["good.example"].matches, "Core topic: lead generation")
  assert.equal(apply["blog.example"].shortlist_rank, 2)
  assert.deepEqual(["famous", "uslist", "rival", "forum", "bad"].map((n) => apply[`${n}.example`].filter_reason), [
    "not_relevant", "not_relevant", "competitor", "moved", "excluded_term",
  ])
  // Weekly
  assert.equal(store["reddit.com/r/leads"].rank !== null, true)
  assert.equal(store["forum.example"].rank !== null, true)
  assert.equal(store["blog.example"].rank, 3)
  assert.equal(store["reddit.com/r/cooking"].hide_reason, "not_relevant")
  assert.ok(!("famous.example" in store) && !("good.example" in store))
})

test("never more than 30 per list, and never filled up with weak ones", async () => {
  const rows = Array.from({ length: 70 }, (_, i) => opp(`s${i}.example`))
  const many = await run({ rows, claude: () => ({}) })
  assert.equal(many.calls.apply.filter((i) => i.shortlist_rank).length, 30)
  assert.equal(many.calls.prompts.length, 2)
  const few = await run({ rows, claude: (s) => (/^s[0-4]\.example$/.test(s) ? {} : { fit: 2 }) })
  assert.equal(few.calls.apply.filter((i) => i.shortlist_rank).length, 5)
  assert.ok(few.calls.apply.filter((i) => !i.shortlist_rank).every((i) => i.filter_reason === "not_relevant"))
})

test("the page check can lower a weekly site but never invents a result", async () => {
  const signals = { status: "ok", finalUrl: null, noindex: false, pageNofollow: false, outbound: { total: 3, dofollow: 3 }, text: "", title: "", outboundHosts: [], actionLinks: [], internalLinks: [], words: 400, hasForm: false, httpStatus: 200 }
  const { store, result } = await run({
    rows: ["gone", "hidden", "closed"].map((n) => opp(`${n}.example`)),
    claude: () => ({ links: "weekly", post_types: ["blog_submission"], post_verdict: "post_here" }),
    page: (url) => (url.includes("gone") ? { ...signals, status: "gone" } : url.includes("hidden") ? { ...signals, noindex: true } : { ...signals, status: "blocked" }),
  })
  assert.deepEqual([store["gone.example"].verdict, store["gone.example"].rank], ["avoid", null])
  assert.equal(store["hidden.example"].verdict, "ok")
  assert.deepEqual([store["closed.example"].verdict, store["closed.example"].checked_page, store["closed.example"].evidence], ["post_here", false, null])
  assert.equal(result.weekly.opened, 2)
})

test("without Claude only sites about the client's topics are suggested, and Weekly isn't guessed", async () => {
  const { result, apply, calls } = await run({
    rows: [opp("good.example"), opp("other.example", { row: { found_title: "Recipes", found_snippet: "" } })],
    spaces: [space("leads")],
    claude: () => { throw new Error("down") },
  })
  assert.equal(result.ai, "skipped")
  assert.equal(apply["good.example"].status, "pending_review")
  assert.equal(apply["other.example"].status, "reserve")
  assert.equal(calls.store.length, 0)
})

test("a site a person decided on is never judged again", async () => {
  const { calls } = await run({
    rows: [],
    spaces: [space("leads")],
    weekly: [{ space_key: "reddit.com/r/leads", found_in: ["standard"], target_ids: [], checked_page: false, decided_by: "u", directory: { site_key: "reddit.com", domain: "reddit.com", rank_target: "reddit.com" } }],
    claude: () => ({}),
  })
  assert.equal(calls.prompts.length, 0)
  assert.equal(calls.store.length, 0)
})
