import "server-only"

import { claudeJson, ClaudeError } from "@/lib/ai/claude"
import { agencyToday } from "@/lib/dates"
import { hasAnthropicKey } from "@/lib/env.server"
import { createSupabaseAdminClient } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import * as P from "../ai-search/prompts"
import { JudgementSchema, PostingSchema } from "../ai-search/schemas"
import { snapshotOf } from "../brief"
import { rejectedBefore } from "../rejected"
import { judge, setupItems } from "../relevance"
import { targetOf } from "../setup"
import { displayHost, siteKeyOf } from "../site-key"
import type { ListingCheck, PlaceCheck } from "./check-schema"
import { WEEKLY_POST_TYPES, type PostType } from "./constants"
import { readPage } from "./page-check"
import { openPlaces, pagesText } from "./place-pages"
import { decidePosting } from "./posting"
import { spaceOf } from "./space"

type Db = Awaited<ReturnType<typeof createSupabaseServerClient>>

/** The client as the checks see it, or why there's no AI check right now. Read with the member's own client (RLS). */
async function clientContext(supabase: Db, clientId: string) {
  if (!hasAnthropicKey()) return { problem: "AI isn't connected, so the relevance couldn't be checked." }
  const admin = createSupabaseAdminClient()
  const { data: budget } = await admin.rpc("dfs_ai_budget_problem")
  if (budget) return { problem: String(budget) }
  const [{ data: client }, { data: profile }, { data: briefRow }, { data: setup }, rejected] = await Promise.all([
    supabase.from("clients").select("name, website, industry").eq("id", clientId).maybeSingle(),
    supabase.from("client_business_profiles").select("services").eq("client_id", clientId).maybeSingle(),
    supabase.from("backlink_briefs").select("*").eq("client_id", clientId).maybeSingle(),
    supabase.rpc("backlink_setup", { p_client_id: clientId }),
    rejectedBefore(supabase, clientId),
  ])
  const brief = snapshotOf(briefRow)
  if (!client || !brief) return { problem: "Finish the backlink setup first." }
  const targets = (((setup ?? {}) as Record<string, unknown>).targets as Record<string, unknown>[] | null) ?? []
  const services = profile?.services ?? []
  const items = setupItems(brief, services, targets.map(targetOf).filter((t) => t.active))
  const block = P.clientBlock({
    name: client.name,
    website: client.website,
    brief,
    services,
    industry: client.industry,
    setup: items,
    rejected,
  })
  return { admin, items, block }
}

const oneLine = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max) || null
const failed = (error: unknown) => {
  if (!(error instanceof ClaudeError)) throw error
  return `The relevance couldn't be checked: ${error.message}`
}

/**
 * One weekly place, checked for one client before it's saved (plan 13, 4.5 and 4.8 step 5): the
 * page is opened, its rules and one post are read, and Claude says how it fits the setup. The same
 * tests as the AI Search. Without AI (no key, budget used up, an error) the page is still read and
 * the relevance stays "Not checked". Nothing is saved here.
 */
export async function checkPlace(clientId: string, url: string, name: string): Promise<PlaceCheck> {
  const key = siteKeyOf(url)!
  const space = spaceOf(url)
  const address = space?.url ?? url
  const supabase = await createSupabaseServerClient()
  const place = { url: address, domain: key.domain }
  const [read, warning, ctx] = await Promise.all([
    openPlaces([place], (p) => p, 1).then((m) => m.get(place)!),
    catalogWarning(supabase, key.domain),
    clientContext(supabase, clientId),
  ])
  const look = read.page ? readPage(read.page) : null
  const pageOnly = (note: string): PlaceCheck => ({
    topicFit: null,
    countryFit: null,
    verdict: look?.avoid ? "avoid" : null,
    matches: null,
    why: null,
    evidence: look?.evidence ?? [],
    checkedPage: look?.checked ?? false,
    rulesNote: null,
    rulesUrl: null,
    postTypes: [],
    warning,
    note,
  })
  if ("problem" in ctx) return pageOnly(ctx.problem!)

  const label = name || space?.name || displayHost(key.siteKey)
  const about = [
    `Place: ${space ? `${label} on ${displayHost(key.siteKey)}` : label}`,
    `Address: ${address}`,
    "Found by: a person on the team, by hand",
  ].join("\n")
  try {
    const r = await claudeJson(ctx.admin, {
      schema: PostingSchema,
      system: P.system(["POSTING_PLACES", "TOXIC_SIGNALS"], ctx.block),
      prompt: P.postingPrompt([{ id: "p1", about, page: pagesText(read) }], agencyToday()),
      feature: "backlinks.place_check",
      clientId,
      effort: "medium",
      maxTokens: 3000,
    })
    const a = r.items[0]
    if (!a) return pageOnly("The relevance check gave no answer. Try again.")
    const judged = judge(a, ctx.items)
    const out = decidePosting(a, judged, read)
    return {
      topicFit: judged.fit,
      countryFit: a.country_fit,
      // A competitor's own site, spam or a link seller is never a place to post.
      verdict: a.verdict !== "keep" ? "avoid" : out.verdict,
      matches: judged.matches,
      why: oneLine(a.reason, 300),
      evidence: out.evidence,
      checkedPage: out.opened,
      rulesNote: out.rulesNote,
      rulesUrl: out.rulesUrl,
      postTypes: (a.post_types as PostType[]).filter((t) => (WEEKLY_POST_TYPES as readonly string[]).includes(t)).slice(0, 3),
      warning,
      note: null,
    }
  } catch (error) {
    return pageOnly(failed(error))
  }
}

/** The same question for a One-time site added by hand: does it fit this client's setup, and what's the step? */
export async function checkListing(clientId: string, url: string, name: string): Promise<ListingCheck> {
  const key = siteKeyOf(url)!
  const supabase = await createSupabaseServerClient()
  const item = { url, domain: key.domain }
  const [read, warning, ctx] = await Promise.all([
    openPlaces([item], (p) => p, 1).then((m) => m.get(item)!),
    catalogWarning(supabase, key.domain),
    clientContext(supabase, clientId),
  ])
  const none = (note: string): ListingCheck => ({
    fit: null,
    matches: null,
    why: null,
    whatToDo: null,
    gone: read.page?.status === "gone" || read.page?.status === "unresolvable",
    warning,
    note,
  })
  if ("problem" in ctx) return none(ctx.problem!)
  try {
    const r = await claudeJson(ctx.admin, {
      schema: JudgementSchema,
      system: P.system(["LINK_TACTICS", "TOXIC_SIGNALS"], ctx.block),
      prompt: P.judgePrompt([
        `id c1\nsite: ${name || displayHost(key.siteKey)} (${key.domain})\naddress: ${url}\nfound by: a person on the team, by hand\n${pagesText(read)}`,
      ]),
      feature: "backlinks.place_check",
      clientId,
      effort: "medium",
      maxTokens: 3000,
    })
    const j = r.items[0]
    if (!j) return none("The relevance check gave no answer. Try again.")
    const judged = judge({ fit: j.relevant, match: j.match, country_fit: j.country_fit }, ctx.items)
    return {
      ...none(""),
      fit: judged.fit,
      matches: judged.matches,
      why: oneLine(j.reason, 300),
      whatToDo: j.what_to_do ?? null,
      note: null,
    }
  } catch (error) {
    return none(failed(error))
  }
}

/** What the team already knows about this site: weak ones stay in the catalog, retired, with a warning. */
async function catalogWarning(supabase: Db, domain: string): Promise<string | null> {
  const { data } = await supabase
    .from("backlink_catalog")
    .select("warnings, active, directory:directories!inner(domain)")
    .eq("directory.domain", domain)
    .not("warnings", "is", null)
    .order("active")
    .limit(1)
  return data?.[0]?.warnings ?? null
}
