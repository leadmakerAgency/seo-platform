"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { z } from "zod"

import { getMedia } from "@/features/content/queries"
import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import type { Permission } from "@/lib/roles"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { REJECT_REASONS, type RejectReason } from "../constants"
import { loginSchema } from "../manual/login-schema"
import { setupProblem } from "../setup"
import { displayHost, siteKeyOf, type SiteKey } from "../site-key"
import { weeklyMarks } from "../manual/match"
import { checkLinks, processLinkChecks } from "./check-links"
import { checkFields, checkSchema, type PlaceCheck } from "./check-schema"
import { WEEKLY_POST_TYPES, MAX_WEEKLY_PICK, POST_TYPE_LABELS, type SearchMode } from "./constants"
import type { Evidence } from "./page-check"
import { checkPlace } from "./place-check"
import { movedDue } from "./plan"
import { MAX_DRAFT, type Suggestion } from "./post-text"
import { writePostText } from "./post-writer"
import { getSavedLinkKeys, getWeeklyCatalog } from "./queries"
import { checkNowSchema, editLinkSchema, newLinksSchema, type CheckNowInput, type EditLinkInput, type NewLinksInput } from "./schemas"
import { spaceOf, spaceProblem } from "./space"
import { weekStart } from "./week"

/**
 * Weekly sites and posts, moving a place between One-time and Weekly, and the Link report. Each action checks its permission
 * here; the database functions check the role and the client again and own every rule.
 */

async function guard(permission: Permission): Promise<string | null> {
  try {
    await requirePermission(permission)
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

const isUuid = (v: unknown): v is string => z.uuid().safeParse(v).success

function dbError(error: { code?: string; message?: string } | null, fallback: string) {
  if (["P0001", "P0002", "42501", "22023"].includes(error?.code ?? "") && error?.message)
    return error.message
  return fallback
}

const DECISIONS = ["approve", "reject", "restore", "promote", "pause", "resume"] as const
export type WeeklyDecision = (typeof DECISIONS)[number]

export async function reviewWeeklySites(
  ids: string[],
  decision: WeeklyDecision,
  mode: SearchMode,
  reason?: RejectReason | null,
  note?: string | null,
): Promise<ActionResult<{ changed: number }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  const clean = [...new Set(ids)].filter(isUuid)
  if (clean.length === 0) return { ok: false, error: "Pick at least one site." }
  if (!DECISIONS.includes(decision)) return { ok: false, error: "Unknown decision." }
  if (decision === "reject" && (!reason || !REJECT_REASONS.includes(reason)))
    return { ok: false, error: "Pick a reason for rejecting." }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("review_post_sites", {
    p_ids: clean,
    p_decision: decision,
    p_reason: decision === "reject" ? reason! : undefined,
    p_note: note?.trim() ? note.trim().slice(0, 500) : undefined,
    p_search: mode === "manual" ? undefined : mode,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true, data: { changed: Number(data ?? 0) } }
}

const postTypes = z
  .array(z.enum(WEEKLY_POST_TYPES as [string, ...string[]]))
  .min(1, "Pick what you'll post there.")
const rulesNote = z.string().trim().max(1000, "Keep the rules under 1,000 characters.")
const notes = z.string().trim().max(2000, "Keep the notes under 2,000 characters.")
const spaceName = z.string().trim().max(160, "Keep the name under 160 characters.")

const addSchema = z.object({
  url: z.string().trim().min(4, "Paste the site's address.").max(1000, "That address is too long."),
  name: z.string().trim().max(120, "Keep the name under 120 characters."),
  postTypes,
  rulesNote,
  notes,
  /** What "Check this site" said, saved along with it. */
  check: checkSchema.nullable().optional(),
})
const editSchema = z.object({
  id: z.uuid(),
  spaceName,
  postTypes,
  rulesNote,
  notes,
  minGapDays: z.number("Use 0 to 90 days.").int("Use whole days.").min(0, "Use 0 to 90 days.").max(90, "Use 0 to 90 days.").optional(),
  maxPerWeek: z.number("Use 1 to 7.").int("Use 1 to 7.").min(1, "Use 1 to 7.").max(7, "Use 1 to 7.").optional(),
})
export type AddWeeklySiteInput = z.input<typeof addSchema>
export type EditWeeklySiteInput = z.input<typeof editSchema>

function formError(error: z.ZodError): { ok: false; error: string; fieldErrors: Record<string, string> } {
  const first = error.issues[0]
  const message = first?.message ?? "Check the form."
  return { ok: false, error: message, fieldErrors: { [String(first?.path[0] ?? "form")]: message } }
}

/** The pasted address as a place we can save, or what's wrong with it. */
function readAddress(raw: string): { problem: string } | { url: string; key: SiteKey } {
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  const key = siteKeyOf(url)
  if (!key) return { problem: "That doesn't look like a website address." }
  const whole = spaceProblem(url)
  return whole ? { problem: whole } : { url, key }
}

/** Opens a place and tests it against the client's setup. Saves nothing. */
export async function checkWeeklySite(clientId: string, rawUrl: string, name: string): Promise<ActionResult<PlaceCheck>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const place = readAddress(String(rawUrl).trim().slice(0, 1000))
  if ("problem" in place) return { ok: false, error: place.problem, fieldErrors: { url: place.problem } }
  const notReady = await setupProblem(clientId)
  if (notReady) return { ok: false, error: notReady }
  return { ok: true, data: await checkPlace(clientId, place.url, String(name).trim().slice(0, 160)) }
}

/** The same check on a site that's already saved; the new answer replaces the old one. */
export async function recheckWeeklySite(clientId: string, id: string): Promise<ActionResult<PlaceCheck>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId) || !isUuid(id)) return { ok: false, error: "Unknown site." }
  const notReady = await setupProblem(clientId)
  if (notReady) return { ok: false, error: notReady }
  const supabase = await createSupabaseServerClient()
  const { data: s } = await supabase
    .from("backlink_post_sites")
    .select("space_name, space_url, found_url, rules_note, directory:directories!inner(name, site_key)")
    .eq("id", id)
    .eq("client_id", clientId)
    .maybeSingle()
  if (!s) return { ok: false, error: "This site no longer exists. Reload the page." }
  const place = readAddress(s.space_url ?? s.found_url ?? s.directory.site_key)
  if ("problem" in place) return { ok: false, error: place.problem }
  const check = await checkPlace(clientId, place.url, s.space_name ?? s.directory.name)
  // Only the page was read: keep the relevance an earlier check found.
  if (check.note) return { ok: true, data: check }
  const { error } = await supabase.rpc("save_post_site", {
    p_client_id: clientId,
    p: {
      id,
      ...checkFields({ ...check, rulesUrl: check.rulesUrl }),
      // The team's own note about the rules stays.
      ...(check.rulesNote && !s.rules_note ? { rules_note: check.rulesNote } : {}),
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the check. Try again.") }
  refresh()
  return { ok: true, data: check }
}

export type CatalogAddResult = { added: number; refused: { name: string; why: string }[] }

/** Weekly sites picked from the catalog, with the marks this client's setup gives them. */
export async function addWeeklyFromCatalog(clientId: string, catalogIds: string[]): Promise<ActionResult<CatalogAddResult>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  const ids = [...new Set(catalogIds)].filter(isUuid)
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  if (ids.length === 0) return { ok: false, error: "Tick at least one site." }
  if (ids.length > MAX_WEEKLY_PICK) return { ok: false, error: `Add at most ${MAX_WEEKLY_PICK} sites at a time.` }
  const notReady = await setupProblem(clientId)
  if (notReady) return { ok: false, error: notReady }
  const { matches, context } = await getWeeklyCatalog(clientId)
  const picked = matches.filter((m) => ids.includes(m.site.id))
  if (picked.length === 0) return { ok: false, error: "These sites are no longer in the catalog. Reload the page." }

  const supabase = await createSupabaseServerClient()
  const out: CatalogAddResult = { added: 0, refused: [] }
  for (const m of picked) {
    const marks = weeklyMarks(m, context)
    const evidence: Evidence[] = [
      { test: "topic", ok: marks.topicFit >= 3, note: marks.matches ? `Matches ${marks.matches.toLowerCase()}` : "A general site, not about one subject" },
      { test: "country", ok: marks.countryFit >= 3, note: marks.countryFit >= 3 ? "Right country, or international" : "Made for another country or area" },
    ]
    const { error } = await supabase.rpc("save_post_site", {
      p_client_id: clientId,
      p: {
        catalog_id: m.site.id,
        topic_fit: marks.topicFit,
        country_fit: marks.countryFit,
        verdict: marks.verdict,
        matches: marks.matches,
        why: m.misfit ? `From the catalog. ${m.misfit}.` : "From the agency's catalog of weekly sites.",
        evidence,
        checked_page: Boolean(m.site.verifiedAt),
      } as Json,
    })
    if (error) out.refused.push({ name: m.site.name, why: dbError(error, "Couldn't be added.") })
    else out.added++
  }
  if (out.added === 0) return { ok: false, error: out.refused.map((r) => `${r.name}: ${r.why}`).join(" ") }
  refresh()
  return { ok: true, data: out }
}

/** A site or topic place someone found by hand: approved straight away, like a hand-added listing. */
export async function addWeeklySite(
  clientId: string,
  input: AddWeeklySiteInput,
): Promise<ActionResult<{ id: string }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = addSchema.safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const v = parsed.data
  const place = readAddress(v.url)
  if ("problem" in place) return { ok: false, error: place.problem, fieldErrors: { url: place.problem } }
  const { url, key } = place
  const notReady = await setupProblem(clientId)
  if (notReady) return { ok: false, error: notReady }

  const space = spaceOf(url)
  const site = displayHost(key.siteKey)
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("save_post_site", {
    p_client_id: clientId,
    p: {
      site_key: key.siteKey,
      domain: key.domain,
      url,
      // The library keeps the site's own name; the topic place's name belongs to this client's row.
      name: space ? site : v.name || site,
      ...(space ? { space_key: space.key, space_name: v.name || space.name, space_url: space.url } : {}),
      post_types: v.postTypes,
      ...(v.check ? checkFields(v.check) : {}),
      ...(v.rulesNote ? { rules_note: v.rulesNote } : {}),
      ...(v.notes ? { notes: v.notes } : {}),
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't add the site. Try again.") }
  refresh()
  return { ok: true, data: { id: String(data) } }
}

export async function updateWeeklySite(
  clientId: string,
  input: EditWeeklySiteInput,
): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = editSchema.safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const v = parsed.data
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("save_post_site", {
    p_client_id: clientId,
    p: {
      id: v.id,
      space_name: v.spaceName,
      post_types: v.postTypes,
      rules_note: v.rulesNote,
      notes: v.notes,
      ...(v.minGapDays === undefined ? {} : { min_gap_days: v.minGapDays }),
      ...(v.maxPerWeek === undefined ? {} : { max_per_week: v.maxPerWeek }),
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true }
}

/** Move a place to the other tab. `from`: the list its row is in. */
export async function moveLinkKind(
  from: "onetime" | "ai" | "weekly",
  id: string,
): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!["onetime", "ai", "weekly"].includes(from) || !isUuid(id))
    return { ok: false, error: "Unknown place." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("move_link_kind", { p_from: from, p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't move it. Try again.") }
  refresh()
  return { ok: true }
}

const url = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "That link is too long.")
    .refine((s) => s === "" || /^https?:\/\/\S+$/i.test(s), "Use a full link starting with https://")
const optionalDay = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date.")])

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date.")
/** One line of the week. Only the fields sent are changed; a new line needs its site, type and week. */
const postSchema = z
  .object({
    id: z.uuid(),
    siteId: z.uuid("Pick the site."),
    type: z.enum(Object.keys(POST_TYPE_LABELS) as [string, ...string[]], "Pick what kind of post it is."),
    weekStart: day,
    status: z.enum(["planned", "doing", "live", "gone", "skipped"]),
    title: z.string().trim().max(300, "Keep it under 300 characters."),
    brief: z.string().trim().max(1000, "Keep it under 1,000 characters."),
    draft: z.string().trim().max(MAX_DRAFT, "Keep the text under 16,000 characters."),
    draftBy: z.enum(["ai", "team"]),
    draftNote: z.string().max(1500),
    articleId: z.uuid().nullable(),
    mediaId: z.uuid().nullable(),
    targetUrl: url(1000),
    anchor: z.string().trim().max(200, "Keep it under 200 characters."),
    assignedTo: z.uuid().nullable(),
    dueOn: optionalDay,
    liveUrl: url(2000),
    liveOn: optionalDay,
    costUsd: z.number("Use a number.").min(0, "Can't be negative.").max(100000).nullable(),
    minutes: z.int("Use whole minutes.").min(1, "Use 1 to 600 minutes.").max(600, "Use 1 to 600 minutes.").nullable(),
    notes: z.string().trim().max(2000, "Keep the notes under 2,000 characters."),
  })
  .partial()
export type WeeklyPostInput = z.input<typeof postSchema>

const POST_FIELDS = {
  id: "id",
  siteId: "post_site_id",
  type: "type",
  weekStart: "week_start",
  status: "status",
  title: "title",
  brief: "brief",
  draft: "draft",
  draftBy: "draft_by",
  draftNote: "draft_note",
  articleId: "article_id",
  mediaId: "media_id",
  targetUrl: "target_url",
  anchor: "anchor",
  assignedTo: "assigned_to",
  dueOn: "due_on",
  liveUrl: "live_url",
  liveOn: "live_on",
  costUsd: "cost_usd",
  minutes: "minutes",
  notes: "notes",
} as const satisfies Record<keyof WeeklyPostInput, string>

const postRow = (v: z.output<typeof postSchema>) =>
  Object.fromEntries(
    Object.entries(v)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [POST_FIELDS[key as keyof WeeklyPostInput], value]),
  )

/** Add or change one line of the week: a site, what to post, its text, who does it, and its live link. */
export async function saveWeeklyPost(clientId: string, input: WeeklyPostInput): Promise<ActionResult<{ id: string }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = postSchema.safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const v = parsed.data
  if (!v.id) {
    if (!v.siteId) return { ok: false, error: "Pick the site.", fieldErrors: { siteId: "Pick the site." } }
    if (!v.type)
      return { ok: false, error: "Pick what kind of post it is.", fieldErrors: { type: "Pick what kind of post it is." } }
    if (!v.weekStart) return { ok: false, error: "Pick the week." }
    const notReady = await setupProblem(clientId)
    if (notReady) return { ok: false, error: notReady }
  }
  if (v.status === "live" && !v.liveUrl)
    return { ok: false, error: "Paste the live link first.", fieldErrors: { liveUrl: "Paste the live link first." } }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("save_backlink_post", { p_client_id: clientId, p: postRow(v) as Json })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the post. Try again.") }
  refresh()
  return { ok: true, data: { id: String(data) } }
}

const planSchema = z
  .array(
    postSchema.pick({ siteId: true, type: true, title: true, articleId: true, mediaId: true, targetUrl: true, assignedTo: true, dueOn: true }),
  )
  .min(1, "There's nothing to add.")
  .max(50)
export type PlanLineInput = z.input<typeof planSchema>[number]

/** "Plan this week": every line at once, or none. The database checks each site and its weekly limit again. */
export async function planWeeklyPosts(
  clientId: string,
  week: string,
  lines: PlanLineInput[],
): Promise<ActionResult<{ added: number }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  const parsed = planSchema.safeParse(lines)
  if (!isUuid(clientId) || !day.safeParse(week).success || !parsed.success)
    return { ok: false, error: "The plan couldn't be read. Reload the page and try again." }
  const notReady = await setupProblem(clientId)
  if (notReady) return { ok: false, error: notReady }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("plan_backlink_week", {
    p_client_id: clientId,
    p_week: week,
    p_lines: parsed.data.map(postRow) as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the plan. Try again.") }
  refresh()
  return { ok: true, data: { added: Number(data) || 0 } }
}

/** Unfinished lines to another week, with their text. Each keeps its weekday as the due date. */
export async function moveWeeklyPosts(
  clientId: string,
  ids: string[],
  week: string,
): Promise<ActionResult<{ moved: number }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId) || ids.length === 0 || ids.length > 50 || !ids.every(isUuid) || !day.safeParse(week).success)
    return { ok: false, error: "Unknown line." }
  const to = weekStart(week)
  const supabase = await createSupabaseServerClient()
  const { data: rows, error } = await supabase
    .from("backlink_posts")
    .select("id, week_start, due_on")
    .eq("client_id", clientId)
    .in("id", ids)
    .in("status", ["planned", "doing"])
  if (error) return { ok: false, error: "Couldn't move it. Try again." }
  let moved = 0
  let problem: string | null = null
  for (const r of rows) {
    const { error: refused } = await supabase.rpc("save_backlink_post", {
      p_client_id: clientId,
      p: { id: r.id, week_start: to, due_on: movedDue(r.due_on, r.week_start, to) } as Json,
    })
    if (refused) problem ??= dbError(refused, "Couldn't move it. Try again.")
    else moved++
  }
  if (moved) refresh()
  return moved || !problem ? { ok: true, data: { moved } } : { ok: false, error: problem }
}

/**
 * Writes a text for one line and saves it there, for a person to read and post (post-writer.ts).
 * `question`: what an answer replies to, pasted from the site.
 */
export async function suggestPostText(
  clientId: string,
  postId: string,
  question: string | null,
): Promise<ActionResult<Suggestion>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId) || !isUuid(postId) || (question !== null && question.length > 1000))
    return { ok: false, error: question && question.length > 1000 ? "Keep the question under 1,000 characters." : "Unknown line." }
  const written = await writePostText(clientId, postId, question)
  if (!written.ok) return written
  const { brief, ...text } = written.data
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("save_backlink_post", {
    p_client_id: clientId,
    p: {
      id: postId,
      ...(text.title ? { title: text.title } : {}),
      ...(question ? { brief } : {}),
      draft: text.text,
      draft_by: "ai",
      draft_note: text.notes.join("\n").slice(0, 1500),
      anchor: text.anchor,
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the text. Try again.") }
  refresh()
  return { ok: true, data: text }
}

export type PostImage = { id: string; name: string; alt: string | null; previewUrl: string | null }

/** The client's own images, for a post that needs one. Signed for an hour. */
export async function getPostImages(clientId: string): Promise<ActionResult<PostImage[]>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const media = await getMedia(clientId)
  return {
    ok: true,
    data: media
      .filter((m) => m.kind === "image")
      .map((m) => ({ id: m.id, name: m.fileName, alt: m.altText ?? m.title, previewUrl: m.previewUrl })),
  }
}

/** A Pin that Content published, added to the report once. Everything comes from the saved post. */
export async function addPinLink(targetId: string): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(targetId)) return { ok: false, error: "Unknown Pin." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("add_pin_link", { p_target_id: targetId })
  if (error) return { ok: false, error: dbError(error, "Couldn't add the Pin. Try again.") }
  checkSoon()
  refresh()
  return { ok: true }
}

export async function deleteWeeklyPost(id: string): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id)) return { ok: false, error: "Unknown post." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("delete_backlink_post", { p_id: id })
  if (error) return { ok: false, error: dbError(error, "Couldn't delete it. Try again.") }
  refresh()
  return { ok: true }
}

/** Link a saved login to a weekly site, or take it off (null). */
export async function linkWeeklyLogin(clientId: string, siteId: string, loginId: string | null): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId) || !isUuid(siteId) || (loginId !== null && !isUuid(loginId)))
    return { ok: false, error: "Unknown login." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("save_post_site", {
    p_client_id: clientId,
    p: { id: siteId, login_id: loginId } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true }
}

/** Save the account made on a weekly site to the vault and link it. */
export async function addWeeklyLogin(siteId: string, input: z.input<typeof loginSchema>): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(siteId)) return { ok: false, error: "Unknown site." }
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." }
  const v = parsed.data
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("add_post_site_login", {
    p_post_site_id: siteId,
    p_site_name: v.siteName,
    p_site_url: v.siteUrl || "",
    p_username: v.username,
    p_password: v.password,
    p_has_2fa: v.has2fa,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the login. Try again.") }
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Link report
// ---------------------------------------------------------------------------

/** New links are checked right after saving; what this misses, the 15-minute job finds. */
function checkSoon() {
  if (!hasSupabaseSecretKey()) return
  after(async () => {
    try {
      await processLinkChecks(createSupabaseAdminClient())
    } catch (e) {
      console.error("[link-check] after saving failed", e)
    }
  })
}

/** The links this client already has, to mark duplicates before anything is saved. */
export async function savedLinkKeys(clientId: string): Promise<ActionResult<string[]>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  return { ok: true, data: await getSavedLinkKeys(clientId) }
}

export type AddLinksResult = { importId: string; added: number; duplicates: number; refused: { url: string; reason: string }[] }

/**
 * One group of links that are already live. A long list comes in several calls with the same
 * importId; the page refreshes once, after the last one.
 */
export async function addReportLinks(clientId: string, input: NewLinksInput): Promise<ActionResult<AddLinksResult>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = newLinksSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the links." }
  const v = parsed.data
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("log_backlink_posts", {
    p_client_id: clientId,
    p_rows: v.links.map((l) => ({
      url: l.url,
      type: l.type,
      live_on: l.liveOn,
      site_name: l.siteName,
      title: l.title,
      target_url: l.targetUrl,
    })) as Json,
    p_made_by: v.madeBy,
    p_file_name: v.fileName ?? undefined,
    p_import_id: v.importId ?? undefined,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the links. Try again.") }
  const r = data as { import_id: string; added: number; duplicates: number[]; refused: { row: number; reason: string }[] }
  if (r.added) checkSoon()
  return {
    ok: true,
    data: {
      importId: r.import_id,
      added: r.added,
      duplicates: r.duplicates.length,
      refused: r.refused.map((x) => ({ url: v.links[x.row - 1]?.url ?? "", reason: x.reason })),
    },
  }
}

/** Takes back everything one paste or file added. */
export async function undoLinkImport(importId: string): Promise<ActionResult<{ removed: number }>> {
  const denied = await guard("backlinks.undo_import")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(importId)) return { ok: false, error: "Unknown import." }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("undo_link_import", { p_import_id: importId })
  if (error) return { ok: false, error: dbError(error, "Couldn't undo it. Try again.") }
  refresh()
  return { ok: true, data: { removed: Number(data ?? 0) } }
}

export async function editReportLink(clientId: string, input: EditLinkInput): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const parsed = editLinkSchema.safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const v = parsed.data
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("save_backlink_post", {
    p_client_id: clientId,
    p: {
      id: v.id,
      type: v.type,
      ...(v.siteName === null ? {} : { site_name: v.siteName }),
      live_url: v.url,
      live_on: v.liveOn,
      target_url: v.targetUrl,
      title: v.title,
    } as Json,
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't save the link. Try again.") }
  checkSoon()
  refresh()
  return { ok: true }
}

/** On topic or a general site, for links without a saved site. Also fills the same website's other links that have no answer. */
export async function setLinkTopic(id: string, onTopic: boolean): Promise<ActionResult<{ links: number }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id) || typeof onTopic !== "boolean") return { ok: false, error: "Unknown link." }
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("set_link_topic", { p_post_id: id, p_on_topic: onTopic })
  if (error) return { ok: false, error: dbError(error, "Couldn't save it. Try again.") }
  refresh()
  return { ok: true, data: { links: data } }
}

/** "The link is gone" takes it out of the count; a mistake can be put back. A listing goes back to Manual Search. */
export async function markReportLink(
  clientId: string,
  source: "post" | "listing",
  id: string,
  gone: boolean,
): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId) || !isUuid(id) || !["post", "listing"].includes(source) || (source === "listing" && !gone))
    return { ok: false, error: "Unknown link." }
  const supabase = await createSupabaseServerClient()
  const { error } = gone
    ? await supabase.rpc("decide_link_check", { p_source: source, p_id: id, p_gone: true })
    : await supabase.rpc("save_backlink_post", { p_client_id: clientId, p: { id, status: "live" } as Json })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true }
}

/** "I opened it, the link is there": for pages the checker can't read or read wrongly. */
export async function confirmReportLink(source: "post" | "listing", id: string): Promise<ActionResult> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  if (!isUuid(id) || !["post", "listing"].includes(source)) return { ok: false, error: "Unknown link." }
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc("decide_link_check", { p_source: source, p_id: id, p_gone: false })
  if (error) return { ok: false, error: dbError(error, "Couldn't save. Try again.") }
  refresh()
  return { ok: true }
}

/** "Check now" for a few links. A longer list comes in several calls; the page refreshes after the last one. */
export async function checkReportLinks(clientId: string, input: CheckNowInput): Promise<ActionResult<{ checked: number }>> {
  const denied = await guard("backlinks.weekly")
  if (denied) return { ok: false, error: denied }
  const parsed = checkNowSchema.safeParse(input)
  if (!isUuid(clientId) || !parsed.success) return { ok: false, error: "Unknown links." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: "Links can't be checked on this server." }
  const ids = (source: "post" | "listing") => parsed.data.filter((l) => l.source === source).map((l) => l.id)
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("request_link_checks", {
    p_client_id: clientId,
    p_posts: ids("post"),
    p_listings: ids("listing"),
  })
  if (error) return { ok: false, error: dbError(error, "Couldn't start the check. Try again.") }
  try {
    return { ok: true, data: { checked: await checkLinks(createSupabaseAdminClient(), data) } }
  } catch (e) {
    console.error("[link-check] check now failed", e)
    return { ok: false, error: "Couldn't save what was found. Try again." }
  }
}
