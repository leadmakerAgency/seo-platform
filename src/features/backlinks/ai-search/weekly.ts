import "server-only"

import { claudeJsonWithUsage, claudeResearch, type CallUsage } from "@/lib/ai/claude"
import type { Json } from "@/lib/supabase/database.types"
import type { DirectoryType } from "../constants"
import { WEEKLY_CAP } from "../links/constants"
import { decidePosting, recentPostOf, rulesLinkOf, type PostingPages } from "../links/posting"
import { spaceOf } from "../links/space"
import { byRelevance, isGeneralPlatform, judge, opensForUs, siteName, suggestable } from "../relevance"
import { scoreOf } from "../scoring"
import { siteKeyOf } from "../site-key"
import { LIMITS, SEARCHES, WEEKLY_GROUPS, type PlannedTask, type WeeklyGroup } from "./config"
import { fetchMany, type PageSignals } from "./fetcher"
import * as P from "./prompts"
import { blocked, callCtx, client, ensureTasks, fromSources, num, outputsOf, parseResearch, runStage, type Ctx, type Rec } from "./run"
import { PostingSchema, WeeklyCandidatesSchema, type PostingAnswer, type WeeklyCandidates } from "./schemas"

/**
 * The Weekly side of a Shockwave AI Search (docs/plans/backlinks/13-one-time-and-weekly-links.md,
 * Phase 4): places where the client can post again and again.
 *   step 4 · research: four kinds of places, Claude with web search
 *   step 9 · collect: those, the topic places where competitors have links, and the One-time finds
 *            that take new posts; then read each place, its rules and one recent post, apply the 8
 *            tests (links/posting.ts) and save the list (public.store_post_sites).
 */

type Found = WeeklyCandidates["items"][number]

/** One place, before the tests. Saved in the "weekly_collect" task, so a resumed run goes on with the same list. */
export type WeeklyPlace = {
  siteKey: string
  domain: string
  rankTarget: string
  type: DirectoryType
  spaceKey: string
  spaceName: string | null
  spaceUrl: string | null
  url: string
  name: string
  why: string
  quote: string
  /** The page that names it, when it wasn't a search result itself. */
  foundOn: string | null
  foundBy: string[]
  targetIds: string[]
}

const placeKey = (p: { siteKey: string; spaceKey: string }) => `${p.siteKey}|${p.spaceKey}`
const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max)

// ---------------------------------------------------------------------------
// Step 4 · research
// ---------------------------------------------------------------------------

export async function stageWeeklyResearch(ctx: Ctx, planned: PlannedTask[]) {
  await ensureTasks(
    ctx,
    planned.map((t) => ({ stage: 4, kind: "weekly", key: t.key, input: { ...t.weekly!, searches: t.searches } })),
  )
  await runStage(
    ctx,
    4,
    async (task) => {
      const input = task.input as { group: WeeklyGroup; topics: string[]; marketIds: string[]; searches: number }
      const markets = ctx.markets.filter((m) => input.marketIds.includes(m.id))
      if (!markets.length) return { output: { items: [] }, status: "skipped" }
      const usage: CallUsage[] = []
      const r = await claudeResearch(ctx.db, {
        system: P.system(["POSTING_PLACES", "TOXIC_SIGNALS"], client(ctx)),
        prompt: P.weeklyPrompt({
          group: input.group,
          places: markets.map((m) => m.label),
          language: markets[0].language.name,
          topics: input.topics,
          searches: input.searches,
        }),
        ctx: callCtx(ctx, 4, task.id),
        maxSearches: input.searches,
        location: { country: markets[0].countryIso },
        blockedDomains: blocked(ctx),
        maxTokens: 5000,
      })
      usage.push(r.usage)
      const parsed = await parseResearch(ctx, 4, task.id, WeeklyCandidatesSchema, P.SHAPES.weekly, r.text, usage)
      const answers = (parsed?.items ?? []).slice(0, LIMITS.candidatesPerTask)
      const items = await reallyFound(answers, r.sources)
      return { output: { items, named: answers.length, queries: r.queries } as unknown as Json, usage }
    },
    { concurrency: 2, searchesPerTask: (t) => num((t.input as Rec).searches, SEARCHES.weekly), kinds: ["weekly"] },
  )
}

/**
 * Only places that exist in what the search returned. Reddit, Quora and groups almost never show up
 * as results themselves, so a place also counts when a result names it: we open that page and look
 * for the link (or "r/name") ourselves. Anything else is dropped, it may be made up.
 */
export async function reallyFound(items: Found[], sources: { url: string }[]): Promise<Found[]> {
  const spaces = new Set(sources.map((s) => spaceOf(s.url)?.key).filter(Boolean))
  const direct: Found[] = []
  const named: Found[] = []
  for (const x of items) {
    const sk = siteKeyOf(x.url)
    if (!sk) continue
    const space = spaceOf(x.url)
    // A whole platform, or one person's page on it, isn't a place to post in.
    if (!space && isGeneralPlatform(sk.domain)) continue
    if (space && isGeneralPlatform(sk.domain) ? spaces.has(space.key) : fromSources(x.url, sources)) direct.push({ ...x, found_on: null })
    else if (x.found_on && fromSources(x.found_on, sources)) named.push(x)
  }
  if (!named.length) return direct
  const pages = await fetchMany([...new Set(named.map((x) => x.found_on!))], (u) => u, LIMITS.fetchConcurrency)
  return [...direct, ...named.filter((x) => namesPlace(pages.get(x.found_on!), x.url))]
}

/** Does this page link to the place, or name the subreddit in its text? */
export function namesPlace(page: Pick<PageSignals, "status" | "text" | "outboundHosts" | "outboundSpaces"> | undefined, url: string): boolean {
  if (page?.status !== "ok") return false
  const space = spaceOf(url)
  if (!space) {
    const host = siteKeyOf(url)?.host
    return Boolean(host && page.outboundHosts.includes(host))
  }
  if (page.outboundSpaces.includes(space.key)) return true
  const sub = /^reddit\.com\/(r\/\w+)$/.exec(space.key)?.[1]
  return Boolean(sub && new RegExp(`(^|[^\\w/])/?${sub}(?!\\w)`, "i").test(page.text))
}

// ---------------------------------------------------------------------------
// Step 9 · collect, test, save
// ---------------------------------------------------------------------------

export type WeeklyResult = { suggested: number; more: number; hidden: number; new: number; opened: number; post_here: number; ok: number }
type Stored = { items: Record<string, unknown>[] }

export async function stageWeeklyList(ctx: Ctx): Promise<WeeklyResult> {
  await ensureTasks(ctx, [{ stage: 9, kind: "weekly_collect", key: "weekly_collect" }])
  await runStage(ctx, 9, async () => ({ output: { places: await collect(ctx) } as unknown as Json }), { kinds: ["weekly_collect"], free: true })
  const [c] = await outputsOf<{ places: WeeklyPlace[] }>(ctx, "weekly_collect")
  const places = c?.output?.places ?? []
  ctx.counts.weekly_places = places.length

  const batches: WeeklyPlace[][] = []
  for (let i = 0; i < places.length; i += LIMITS.postingBatch) batches.push(places.slice(i, i + LIMITS.postingBatch))
  await ensureTasks(ctx, [
    ...batches.map((b, i) => ({ stage: 9, kind: "posting", key: `posting:${i + 1}`, input: { keys: b.map(placeKey) } })),
    { stage: 9, kind: "weekly_store", key: "weekly_store" },
  ])
  const by = new Map(places.map((p) => [placeKey(p), p]))
  await runStage(
    ctx,
    9,
    async (task) => {
      const batch = (((task.input as Rec).keys as string[]) ?? []).map((k) => by.get(k)).filter((p): p is WeeklyPlace => Boolean(p))
      if (!batch.length) return { output: { items: [] }, status: "skipped" }
      const { rows, usage } = await testPlaces(ctx, task.id, batch)
      return { output: { items: rows } as unknown as Json, usage }
    },
    { kinds: ["posting"], concurrency: 3 },
  )
  await runStage(ctx, 9, async () => ({ output: (await store(ctx)) as unknown as Json }), { kinds: ["weekly_store"], free: true })
  const [s] = await outputsOf<WeeklyResult>(ctx, "weekly_store")
  if (!s?.output) throw new Error("The weekly sites couldn't be saved.")
  return s.output
}

/** Everything this run found that could take a post every week, best supported first. */
async function collect(ctx: Ctx): Promise<WeeklyPlace[]> {
  const [{ data: existing, error }, { data: links }, { data: finds }] = await Promise.all([
    ctx.db
      .from("backlink_post_sites")
      .select("space_key, space_name, space_url, found_url, found_title, found_in, status, target_ids, why, decided_by, directory:directories!inner(site_key, type)")
      .eq("client_id", ctx.clientId)
      .limit(5000),
    ctx.db
      .from("ai_link_prospects")
      .select("competitor_links, link_kind")
      .eq("client_id", ctx.clientId)
      .gt("shared_count", 0)
      .limit(1000),
    ctx.db
      .from("ai_link_prospects")
      .select("page_url, reason, scores, found_by, target_ids, country_fit, verdict, directory:directories!inner(site_key, name, type)")
      .eq("client_id", ctx.clientId)
      .eq("last_run_id", ctx.run.id)
      .eq("repeatable", true)
      .eq("verdict", "keep")
      .limit(400),
  ])
  if (error) throw new Error(`Could not load the weekly sites: ${error.message}`)
  const decided = new Set(
    (existing ?? []).filter((r) => r.decided_by).map((r) => placeKey({ siteKey: (r.directory as unknown as { site_key: string }).site_key, spaceKey: r.space_key })),
  )
  const rivals = new Set([...Object.values(ctx.competitors).flat().map((c) => c.domain), ...ctx.gapCompetitors.map((c) => c.domain), ...ctx.savedCompetitors])
  const exclude = ctx.brief.exclude_terms.map((t) => t.toLowerCase()).filter(Boolean)
  const known = new Set(ctx.markets.map((m) => m.id))
  const all = new Map<string, WeeklyPlace>()

  const add = (raw: { url: string; name: string; why: string; quote?: string; foundOn?: string | null; by: string; type: DirectoryType; targets: string[] }) => {
    const sk = siteKeyOf(raw.url)
    if (!sk || rivals.has(sk.domain) || (ctx.domain && sk.domain === ctx.domain)) return
    const space = spaceOf(raw.url)
    if (!space && isGeneralPlatform(sk.domain)) return
    const text = `${raw.name} ${raw.why} ${raw.quote ?? ""}`.toLowerCase()
    if (exclude.some((t) => text.includes(t))) return
    const key = placeKey({ siteKey: sk.siteKey, spaceKey: space?.key ?? "" })
    if (decided.has(key)) return
    const targets = raw.targets.filter((t) => known.has(t))
    const have = all.get(key)
    if (have) {
      if (!have.foundBy.includes(raw.by)) have.foundBy.push(raw.by)
      have.targetIds = [...new Set([...have.targetIds, ...targets])]
      have.foundOn = have.foundOn && raw.foundOn ? have.foundOn : null
      return
    }
    all.set(key, {
      siteKey: sk.siteKey,
      domain: sk.domain,
      rankTarget: sk.rankTarget,
      type: space ? "community" : raw.type,
      spaceKey: space?.key ?? "",
      // "Group 12345" says nothing; the name it was found with does.
      spaceName: space ? (/^Group /.test(space.name) ? clean(raw.name, 160) || space.name : space.name) : null,
      spaceUrl: space?.url ?? null,
      url: raw.url.slice(0, 1000),
      name: clean(raw.name, 200) || sk.siteKey,
      why: clean(raw.why, 200),
      quote: clean(raw.quote ?? "", 240),
      foundOn: raw.foundOn ?? null,
      foundBy: [raw.by],
      targetIds: targets,
    })
  }

  for (const r of await outputsOf<{ items: Found[] }>(ctx, "weekly")) {
    const group = WEEKLY_GROUPS.find((g) => g.key === r.input.group)
    if (!group) continue
    for (const x of r.output?.items ?? []) {
      add({ url: x.url, name: x.name, why: x.why, quote: x.quote, foundOn: x.found_on, by: group.key, type: group.type, targets: (r.input.marketIds as string[]) ?? [] })
    }
  }
  // One-time finds that take new posts as well.
  for (const f of finds ?? []) {
    const d = f.directory as unknown as { site_key: string; name: string; type: DirectoryType }
    const s = (f.scores ?? {}) as Rec
    if (!f.page_url || num(s.fit) < 3) continue
    add({ url: f.page_url, name: String(s.name || d.name), why: f.reason ?? "", by: "onetime_find", type: d.type, targets: f.target_ids })
  }
  // Where competitors post: topic places, forums and articles among their saved links (no new cost).
  for (const row of links ?? []) {
    for (const l of (Array.isArray(row.competitor_links) ? row.competitor_links : []) as { url_from?: string; competitor?: string; title?: string }[]) {
      if (!l.url_from || !/^https?:/i.test(l.url_from)) continue
      if (!spaceOf(l.url_from) && row.link_kind !== "forum_or_comment" && row.link_kind !== "guest_article") continue
      add({
        url: l.url_from,
        name: l.title ?? "",
        why: `A competitor (${l.competitor ?? "unknown"}) has a link there`,
        by: "competitor_posts",
        type: row.link_kind === "guest_article" ? "news_blog" : "community",
        targets: [],
      })
    }
  }
  // What earlier AI searches left waiting is tested again with today's setup.
  for (const r of existing ?? []) {
    if (r.decided_by || !r.found_in.includes("ai") || !["suggested", "more"].includes(r.status)) continue
    const d = r.directory as unknown as { site_key: string; type: DirectoryType }
    add({
      url: r.space_url ?? r.found_url ?? `https://${d.site_key}`,
      name: r.space_name ?? r.found_title ?? d.site_key,
      why: r.why ?? "",
      by: "earlier",
      type: d.type,
      targets: r.target_ids,
    })
  }
  const old = (p: WeeklyPlace) => Number(p.foundBy.length === 1 && p.foundBy[0] === "earlier")
  return [...all.values()].sort((a, b) => old(a) - old(b) || b.foundBy.length - a.foundBy.length).slice(0, LIMITS.weeklyPlaces)
}

const FOUND_BY: Record<string, string> = {
  ...Object.fromEntries(WEEKLY_GROUPS.map((g) => [g.key, `web search: ${g.label.toLowerCase()}`])),
  onetime_find: "the One-time search",
  competitor_posts: "a competitor's links",
  earlier: "an earlier search",
}

/** Opens each place, its rules page and one post, then Claude reads them and the code decides. */
async function testPlaces(ctx: Ctx, taskId: string, batch: WeeklyPlace[]) {
  const address = (p: WeeklyPlace) => p.spaceUrl ?? p.url
  const pages = await fetchMany(batch.filter((p) => opensForUs(p.domain)), address, LIMITS.fetchConcurrency)
  const extra = [...pages].flatMap(([p, page]) =>
    page.status === "ok"
      ? [
          { p, what: "rules" as const, url: rulesLinkOf(page) },
          { p, what: "post" as const, url: recentPostOf(page) },
        ].filter((x): x is typeof x & { url: string } => x.url !== null)
      : [],
  )
  const more = await fetchMany(extra, (x) => x.url, LIMITS.fetchConcurrency)
  const read = new Map<WeeklyPlace, PostingPages>(batch.map((p) => [p, { page: pages.get(p) ?? null, rules: null, post: null }]))
  for (const [x, page] of more) read.get(x.p)![x.what] = page

  const text = (label: string, page: PageSignals | null, max: number) =>
    page?.status === "ok" ? `${label} (${page.finalUrl}):\n${page.title ?? ""}\n${page.text.slice(0, max)}` : ""
  const r = await claudeJsonWithUsage(ctx.db, {
    schema: PostingSchema,
    system: P.system(["POSTING_PLACES", "TOXIC_SIGNALS"], client(ctx)),
    prompt: P.postingPrompt(
      batch.map((p, i) => {
        const g = read.get(p)!
        const seen = [text("The place", g.page, 3000), text("Its rules page", g.rules, 2500), text("One post there", g.post, 1200)].filter(Boolean)
        return {
          id: `p${i + 1}`,
          about: [
            `Place: ${p.spaceName ? `${p.spaceName} on ${p.siteKey}` : p.name}`,
            `Address: ${address(p)}`,
            `Found by: ${p.foundBy.map((b) => FOUND_BY[b] ?? b).join(", ")}${p.foundOn ? ` (named on ${p.foundOn})` : ""}`,
            p.why ? `Why found: ${p.why}` : "",
            p.quote ? `Search result: ${p.quote}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
          page: seen.join("\n\n") || "(not opened)",
        }
      }),
      new Date().toISOString().slice(0, 10),
    ),
    ...callCtx(ctx, 9, taskId),
    feature: "ai_search.posting",
    stage: "posting",
    effort: "medium",
    maxTokens: 6000,
  })

  // Only ids we gave count, the first answer for each.
  const answers = new Map<WeeklyPlace, PostingAnswer>()
  for (const a of r.data.items) {
    const p = batch[Number(/^p(\d+)$/.exec(a.id)?.[1] ?? 0) - 1]
    if (p && !answers.has(p)) answers.set(p, a)
  }
  const rows: Record<string, unknown>[] = []
  for (const [p, a] of answers) {
    const judged = judge(a, ctx.setup)
    const result = decidePosting(a, judged, read.get(p)!, p.foundOn)
    const hide = a.verdict === "competitor" ? "competitor" : a.verdict === "irrelevant" || (a.verdict === "keep" && judged.low) ? "not_relevant" : a.verdict !== "keep" ? "ai_rejected" : null
    rows.push({
      site_key: p.siteKey,
      domain: p.domain,
      rank_target: p.rankTarget,
      name: p.spaceKey ? p.siteKey : siteName(p.siteKey, p.name, a.name),
      type: p.type,
      space_key: p.spaceKey,
      space_name: p.spaceName,
      space_url: p.spaceUrl,
      hide_reason: hide,
      post_types: a.post_types.slice(0, 3),
      topic_fit: judged.fit,
      country_fit: a.country_fit,
      verdict: hide ? "avoid" : result.verdict,
      matches: judged.matches,
      why: clean(a.reason, 300),
      evidence: result.evidence,
      checked_page: result.opened,
      rules_note: result.rulesNote,
      rules_url: result.rulesUrl,
      found_url: p.url,
      found_title: p.name,
      target_ids: p.targetIds,
      doable: a.doable,
    })
  }
  return { rows, usage: [r.usage] }
}

/** Relevance first; up to 30 in the top list, never filled up with weak ones. */
async function store(ctx: Ctx): Promise<WeeklyResult> {
  const rows = (await outputsOf<Stored>(ctx, "posting")).flatMap((o) => o.output?.items ?? [])
  const strength = new Map<string, { authority: number | null; spam: number | null }>()
  const keys = [...new Set(rows.map((r) => String(r.site_key)))]
  if (keys.length) {
    const { data } = await ctx.db.from("directories").select("site_key, authority, spam_score").in("site_key", keys)
    for (const d of data ?? []) strength.set(d.site_key, { authority: d.authority, spam: d.spam_score })
  }
  const rankable = (r: Record<string, unknown>) => {
    const s = strength.get(String(r.site_key)) ?? { authority: null, spam: null }
    return { fit: num(r.topic_fit), doable: num(r.doable), score: scoreOf(0.5, s.authority, s.spam), spam: s.spam, verdict: String(r.verdict) }
  }
  const top = rows
    .filter((r) => !r.hide_reason && suggestable(rankable(r)))
    .sort((a, b) => byRelevance(rankable(a), rankable(b)))
    .slice(0, WEEKLY_CAP)
  const rank = new Map(top.map((r, i) => [r, i + 1]))
  // One call: the function numbers the list again from the ranks it gets.
  const { data, error } = await ctx.db.rpc("store_post_sites", {
    p_search: "ai",
    p_run_id: ctx.run.id,
    p_items: rows.map((r) => ({ ...r, rank: rank.get(r) ?? null })) as unknown as Json,
  })
  if (error) throw new Error(`Could not save the weekly sites: ${error.message}`)
  const d = (data ?? {}) as Rec
  return {
    suggested: num(d.suggested),
    more: num(d.more),
    hidden: num(d.hidden),
    new: num(d.new),
    opened: rows.filter((r) => r.checked_page).length,
    post_here: rows.filter((r) => !r.hide_reason && r.verdict === "post_here").length,
    ok: rows.filter((r) => !r.hide_reason && r.verdict === "ok").length,
  }
}
