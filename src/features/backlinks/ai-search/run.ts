import "server-only"

import type { z } from "zod"

import { ClaudeError, claudeJsonWithUsage, type CallUsage } from "@/lib/ai/claude"
import type { Db } from "@/lib/dataforseo/client"
import type { Json, Tables } from "@/lib/supabase/database.types"
import { snapshotOf, type BriefSnapshot } from "../brief"
import { rejectedBefore } from "../rejected"
import { setupItems, type SetupItem } from "../relevance"
import { LOOKS_FOR, type LooksFor } from "../search-plan"
import { registrableDomain } from "../site-key"
import { cleanDomain } from "./competitors"
import { languageOf, type CategoryKey, type Market } from "./config"
import { parseWith } from "./parse"
import * as P from "./prompts"
import type { Dossier } from "./schemas"

/**
 * What every step of a Shockwave AI Search shares: the run's context, its tasks (created once, run
 * with a cost and search limit, resumed after a redeploy) and the checks on what Claude found.
 * The steps are in pipeline.ts (One-time) and weekly.ts (Weekly).
 */

export type Run = Tables<"ai_search_runs">
export type Task = Tables<"ai_search_tasks">

export class StopRun extends Error {}
export class Released extends Error {}

export const HEARTBEAT_MS = 30_000
export const STAGE_NAMES: Record<number, string> = {
  1: "dossier",
  2: "ranking",
  3: "competitors",
  4: "research",
  5: "merge",
  6: "verify",
  8: "judge",
  9: "pick",
}

// A redeploy sends SIGTERM and gives ~120 s before KILL: stop starting tasks and hand the run back.
export let stopping = false
let hooked = false
export function hookShutdown() {
  if (hooked || typeof process === "undefined" || typeof process.once !== "function") return
  hooked = true
  process.once("SIGTERM", () => {
    stopping = true
    // If nothing else handles SIGTERM, our listener would keep the process alive until KILL:
    // give the worker time to hand its run back, then exit.
    if (process.listenerCount("SIGTERM") === 0) setTimeout(() => process.exit(0), 25_000).unref?.()
  })
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export type Ctx = {
  db: Db
  run: Run
  clientId: string
  name: string
  website: string | null
  domain: string | null
  services: string[]
  industry: string | null
  profileText: string
  brief: BriefSnapshot
  markets: Market[]
  disabled: CategoryKey[]
  caps: { maxUsd: number; maxSearches: number; searchPrice: number }
  spent: number
  searches: number
  dossier: Dossier | null
  competitors: Record<string, { domain: string; name: string }[]>
  counts: Record<string, unknown>
  kind: "full" | "competitors"
  /** Which tabs this run fills. */
  looksFor: LooksFor
  /** The client's setup as numbered items: every site must match one of them (plan 13, 4.8). */
  setup: SetupItem[]
  /** Sites the team called "Not relevant" before. */
  rejected: string[]
  /** The client's saved competitors, so they aren't suggested even when this run didn't look for them. */
  savedCompetitors: string[]
  /** Competitor backlinks: on for "competitors" runs, and for full runs with the switch on. */
  gap: GapOptions | null
  gapCompetitors: { domain: string; name: string }[]
}

export type GapOptions = {
  requested: string[]
  minShared: number
  includeSingle: boolean
  maxSites: number
  refresh: boolean
  useDfs: boolean
}

export type Rec = Record<string, unknown>
export const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v ?? d) || d)

export async function loadContext(db: Db, run: Run): Promise<Ctx> {
  const [{ data: client, error }, { data: profile }, { data: targets }, { data: calls }, { data: rivals }, rejected] = await Promise.all([
    db.from("clients").select("id, name, industry, website, stage").eq("id", run.client_id).single(),
    db
      .from("client_business_profiles")
      .select("business_name, services, primary_category, other_categories, website, description, year_founded")
      .eq("client_id", run.client_id)
      .maybeSingle(),
    db
      .from("backlink_targets")
      .select("id, label, kind, country_iso, city, region_name")
      .in("id", run.target_ids.length ? run.target_ids : ["00000000-0000-0000-0000-000000000000"]),
    db.from("ai_calls").select("cost_usd, web_searches").eq("ref", run.id),
    db.from("client_competitors").select("domain").eq("client_id", run.client_id).eq("active", true),
    rejectedBefore(db, run.client_id),
  ])
  if (error || !client) throw new StopRun("Client not found.")
  if (client.stage === "paused" || client.stage === "churned") throw new StopRun("This client is paused or has left.")
  const params = (run.params ?? {}) as Rec
  const brief = snapshotOf(params.brief)
  if (!brief) throw new StopRun("This search has no strategy brief. Run it again from the Backlinks page.")
  const markets: Market[] = (targets ?? []).map((t) => ({
    id: t.id,
    label: t.label,
    kind: t.kind as Market["kind"],
    countryIso: t.country_iso,
    city: t.city,
    region: t.region_name,
    language: languageOf(t.country_iso),
  }))
  if (markets.length === 0) throw new StopRun("The places for this search were removed. Add places and run it again.")
  const website = (profile?.website || client.website || "").trim() || null
  const host = website ? safeHost(website) : null
  const caps = (params.caps ?? {}) as Rec
  const options = (params.options ?? {}) as Rec
  const services = [...new Set([...(profile?.services ?? []), profile?.primary_category ?? ""].filter(Boolean))].slice(0, 12)
  // What the business is, never where it is: the address and service areas stay out, so Claude
  // plans searches only for the run's places (docs/plans/target-locations/00-plan.md).
  const profileText = [
    `Business name: ${profile?.business_name ?? client.name}`,
    website ? `Website: ${website}` : null,
    client.industry ? `Industry: ${client.industry}` : null,
    profile?.primary_category ? `Primary category: ${profile.primary_category}` : null,
    profile?.other_categories?.length ? `Other categories: ${profile.other_categories.join(", ")}` : null,
    services.length ? `Services: ${services.join(", ")}` : null,
    profile?.year_founded ? `Founded: ${profile.year_founded}` : null,
    profile?.description ? `Description: ${profile.description}` : null,
  ]
    .filter(Boolean)
    .join("\n")
  return {
    db,
    run,
    clientId: client.id,
    name: profile?.business_name || client.name,
    website,
    domain: host ? registrableDomain(host) : null,
    services,
    industry: client.industry,
    profileText,
    brief,
    markets,
    disabled: Array.isArray(options.disabled) ? (options.disabled as CategoryKey[]) : [],
    caps: {
      maxUsd: num(caps.max_usd, 4),
      maxSearches: num(caps.max_web_searches, 80),
      searchPrice: num(caps.web_search_price, 0.01),
    },
    spent: (calls ?? []).reduce((n, c) => n + Number(c.cost_usd), 0),
    searches: (calls ?? []).reduce((n, c) => n + (c.web_searches ?? 0), 0),
    dossier: null,
    competitors: {},
    counts: { ...((run.counts ?? {}) as Rec) },
    kind: run.kind === "competitors" ? "competitors" : "full",
    looksFor: LOOKS_FOR.find((l) => l === run.looks_for) ?? "onetime",
    setup: setupItems(brief, services, markets),
    rejected,
    savedCompetitors: (rivals ?? []).map((c) => c.domain),
    gap:
      run.kind === "competitors" || options.gap === true
        ? {
            requested: (run.competitors ?? []).map((d) => cleanDomain(d)).filter((d): d is string => Boolean(d)),
            minShared: Math.min(5, Math.max(1, num(options.min_shared, num(caps.gap_min_shared, 2)))),
            includeSingle: options.include_single === true,
            maxSites: Math.min(500, Math.max(20, num(options.max_sites, num(caps.gap_max_sites, 150)))),
            refresh: options.refresh === true,
            useDfs: options.use_dataforseo !== false,
          }
        : null,
    gapCompetitors: [],
  }
}

export function safeHost(url: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase()
  } catch {
    return null
  }
}

export const client = (ctx: Ctx) =>
  P.clientBlock({
    name: ctx.name,
    website: ctx.website,
    brief: ctx.brief,
    dossier: ctx.dossier,
    services: ctx.services,
    industry: ctx.industry,
    setup: ctx.setup,
    rejected: ctx.rejected,
  })

export const callCtx = (ctx: Ctx, stage: number, taskId: string | null) => ({
  feature: `ai_search.${STAGE_NAMES[stage] ?? "step"}`,
  clientId: ctx.clientId,
  ref: ctx.run.id,
  stage: STAGE_NAMES[stage] ?? null,
  taskId,
  searchPrice: ctx.caps.searchPrice,
})

// ---------------------------------------------------------------------------
// Tasks: create once, run what's left, record usage
// ---------------------------------------------------------------------------

export type TaskResult = { output: Json; usage?: CallUsage[]; status?: "done" | "skipped" }

export async function ensureTasks(ctx: Ctx, tasks: { stage: number; kind: string; key: string; input?: Json }[]) {
  if (!tasks.length) return
  for (let i = 0; i < tasks.length; i += 200) {
    const { error } = await ctx.db.from("ai_search_tasks").upsert(
      tasks.slice(i, i + 200).map((t) => ({
        run_id: ctx.run.id,
        client_id: ctx.clientId,
        stage: t.stage,
        kind: t.kind,
        key: t.key.slice(0, 300),
        input: t.input ?? {},
      })),
      { onConflict: "run_id,key", ignoreDuplicates: true },
    )
    if (error) throw new Error(`Could not save the plan of work: ${error.message}`)
  }
}

export async function tasksOf(ctx: Ctx, stage: number) {
  const { data, error } = await ctx.db
    .from("ai_search_tasks")
    .select("*")
    .eq("run_id", ctx.run.id)
    .eq("stage", stage)
    .order("created_at")
  if (error) throw new Error(error.message)
  return data ?? []
}

export function sumUsage(list: CallUsage[] = []) {
  return list.reduce(
    (a, u) => ({
      tokensIn: a.tokensIn + u.inputTokens + u.cacheRead + u.cacheWrite,
      tokensOut: a.tokensOut + u.outputTokens,
      searches: a.searches + u.webSearches,
      cost: a.cost + u.cost,
      model: u.model || a.model,
    }),
    { tokensIn: 0, tokensOut: 0, searches: 0, cost: 0, model: "" },
  )
}

let lastProgress = 0
export async function progress(ctx: Ctx, force = false) {
  if (!force && Date.now() - lastProgress < 3000) return
  lastProgress = Date.now()
  await ctx.db
    .from("ai_search_runs")
    .update({
      counts: ctx.counts as Json,
      cost_usd: Math.round(ctx.spent * 10000) / 10000,
      web_searches: ctx.searches,
      heartbeat_at: new Date().toISOString(),
    })
    .eq("id", ctx.run.id)
}

/**
 * Run a stage's queued tasks with limited concurrency. Over the cost or search cap, the rest are
 * skipped (the run finishes with what it has). A failed task is tried once more.
 */
export async function runStage(
  ctx: Ctx,
  stage: number,
  handler: (task: Task) => Promise<TaskResult>,
  opts: { concurrency?: number; searchesPerTask?: (t: Task) => number; kinds?: string[]; free?: boolean } = {},
) {
  await ctx.db.from("ai_search_runs").update({ stage }).eq("id", ctx.run.id)
  // A stage can hold tasks of several steps (research and the link gap share step 4).
  const queue = (await tasksOf(ctx, stage)).filter((t) => t.status === "queued" && (!opts.kinds || opts.kinds.includes(t.kind)))
  let i = 0
  const worker = async () => {
    while (i < queue.length) {
      if (stopping) throw new Released()
      const task = queue[i++]
      const wantSearches = opts.searchesPerTask?.(task) ?? 0
      // Steps that spend nothing (free) still run at the limit, so what was found gets saved.
      if (!opts.free && (ctx.spent >= ctx.caps.maxUsd || (wantSearches > 0 && ctx.searches + wantSearches > ctx.caps.maxSearches))) {
        await ctx.db
          .from("ai_search_tasks")
          .update({ status: "skipped", error: "Stopped at the run's cost or search limit.", finished_at: new Date().toISOString() })
          .eq("id", task.id)
        ctx.counts.capped = true
        continue
      }
      await ctx.db
        .from("ai_search_tasks")
        .update({ status: "running", started_at: new Date().toISOString(), attempts: task.attempts + 1 })
        .eq("id", task.id)
      try {
        const r = await handler(task)
        const u = sumUsage(r.usage)
        ctx.spent += u.cost
        ctx.searches += u.searches
        await ctx.db
          .from("ai_search_tasks")
          .update({
            status: r.status ?? "done",
            output: r.output,
            error: null,
            tokens_in: u.tokensIn,
            tokens_out: u.tokensOut,
            web_searches: u.searches,
            cost_usd: Math.round(u.cost * 100000) / 100000,
            model: u.model || null,
            prompt_version: (P.PROMPT_VERSIONS as Record<string, string>)[task.kind] ?? null,
            finished_at: new Date().toISOString(),
          })
          .eq("id", task.id)
      } catch (e) {
        if (e instanceof Released || e instanceof StopRun) throw e
        const message = e instanceof Error ? e.message : String(e)
        console.error("[ai-search] task failed", ctx.run.id, task.key, message)
        const retry = task.attempts + 1 < 2 && !(e instanceof ClaudeError && e.kind === "not_configured")
        await ctx.db
          .from("ai_search_tasks")
          .update({
            status: retry ? "queued" : "failed",
            error: message.slice(0, 500),
            finished_at: retry ? null : new Date().toISOString(),
          })
          .eq("id", task.id)
        if (e instanceof ClaudeError && e.kind === "not_configured") throw new StopRun(e.message)
        if (retry) queue.push({ ...task, attempts: task.attempts + 1 })
      }
      await progress(ctx)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.concurrency ?? 1, queue.length || 1)) }, worker))
  await progress(ctx, true)
}

export const outputsOf = async <T>(ctx: Ctx, kind: string) =>
  (await ctx.db.from("ai_search_tasks").select("key, input, output").eq("run_id", ctx.run.id).eq("kind", kind).eq("status", "done"))
    .data?.map((t) => ({ key: t.key, input: t.input as Rec, output: t.output as T })) ?? []

/** Research answers are text: parse, or run a cheap repair call without tools. */
export async function parseResearch<S extends z.ZodType>(
  ctx: Ctx,
  stage: number,
  taskId: string,
  schema: S,
  shape: string,
  text: string,
  usage: CallUsage[],
): Promise<z.infer<S> | null> {
  const direct = parseWith(schema, text)
  if (direct) return direct
  if (!text.trim()) return null
  const r = await claudeJsonWithUsage(ctx.db, {
    schema,
    system: { stable: "You convert text into the requested JSON. Only data, no commentary." },
    prompt: P.repairPrompt(text, shape),
    feature: `ai_search.repair`,
    clientId: ctx.clientId,
    ref: ctx.run.id,
    stage: STAGE_NAMES[stage],
    taskId,
    maxTokens: 6000,
  })
  usage.push(r.usage)
  return r.data
}

/** Keep only URLs Claude actually saw in its search results (same host), so invented ones drop. */
export function fromSources(url: string, sources: { url: string }[]) {
  let host: string
  try {
    host = new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return false
  }
  return sources.some((s) => {
    try {
      return new URL(s.url).hostname.replace(/^www\./, "") === host
    } catch {
      return false
    }
  })
}

export const blocked = (ctx: Ctx) =>
  [...new Set([ctx.domain, ...Object.values(ctx.competitors).flat().map((c) => c.domain), ...ctx.gapCompetitors.map((c) => c.domain), ...ctx.savedCompetitors])].filter(
    (d): d is string => Boolean(d),
  )

export function domainOf(url: string) {
  const h = safeHost(url)
  return h ? registrableDomain(h) : null
}

