"use server"

import { refresh } from "next/cache"

import type { Db } from "@/features/connections/sync"
import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission, type CurrentMember } from "@/lib/auth"
import { requestOrigin } from "@/lib/origin"
import type { Permission } from "@/lib/roles"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { saveArticle, savePost, type PostInput } from "./actions"
import { sendApprovalEmail } from "./approval-email"
import { BLOCKED_PLATFORMS } from "./constants"
import { getArticle, getPost } from "./queries"
import { utcToZoned, zonedToUtc } from "./time"
import { IDEA_KINDS, SNIPPET_KINDS, type IdeaKind, type SnippetKind } from "./upgrade-constants"

/**
 * Server Actions of the content upgrade (docs/plans/content-upgrade/). Every one starts with
 * requirePermission and writes through a database function that checks the role and the client
 * again; the tables themselves are read-only.
 */

type Ctx = { member: CurrentMember; db: Db }

async function guard(permission: Permission): Promise<Ctx | { error: string }> {
  try {
    const member = await requirePermission(permission)
    return { member, db: (await createSupabaseServerClient()) as unknown as Db }
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message }
    throw error
  }
}

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
const dbMessage = (e: { message: string; code?: string } | null, fallback: string) =>
  e && (e.code === "P0001" || e.code === "22023" || e.code === "42501") ? e.message : fallback
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

// ---------------------------------------------------------------------------
// Labels and owners
// ---------------------------------------------------------------------------

export async function saveLabel(clientId: string, input: { id?: string | null; name: string; slot: number }): Promise<ActionResult<{ id: string }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(clientId)) return fail("Unknown client.")
  const { data, error } = await g.db.rpc("save_content_label", {
    p_client_id: clientId,
    p: { id: input.id ?? null, name: String(input.name ?? "").slice(0, 60), color_slot: Math.round(Number(input.slot) || 1) } as Json,
  })
  if (error) return fail(dbMessage(error, "Couldn't save the label. Try again."))
  refresh()
  return { ok: true, data: { id: data as string } }
}

export async function archiveLabel(labelId: string): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(labelId)) return fail("Unknown label.")
  const { error } = await g.db.rpc("archive_content_label", { p_id: labelId })
  if (error) return fail(dbMessage(error, "Couldn't remove the label. Try again."))
  refresh()
  return { ok: true }
}

/** Sets or clears the label and the owner of a post or article. Pass only what changes. */
export async function setContentMeta(
  kind: "post" | "article",
  id: string,
  patch: { labelId?: string | null; assigneeId?: string | null },
): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(id)) return fail("Unknown item.")
  const p: Record<string, string | null> = {}
  if ("labelId" in patch) p.label_id = isUuid(patch.labelId) ? patch.labelId : null
  if ("assigneeId" in patch) p.assignee_id = isUuid(patch.assigneeId) ? patch.assigneeId : null
  const { error } = await g.db.rpc("set_content_meta", { p_kind: kind, p_id: id, p: p as Json })
  if (error) return fail(dbMessage(error, "Couldn't save that. Try again."))
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Moving things on the calendar
// ---------------------------------------------------------------------------

/**
 * Moves a post, article or idea to another day, keeping its time of day. A scheduled post is
 * saved the normal way, so Zernio gets the new time (and the usual checks apply).
 */
export async function rescheduleContent(kind: "post" | "article" | "idea", id: string, day: string, clientId: string): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(id) || !isUuid(clientId) || !isDay(day)) return fail("Pick a day.")

  if (kind === "idea") {
    const { error } = await g.db.rpc("reschedule_content", { p_kind: "idea", p_id: id, p_when: `${day}T12:00:00Z` })
    if (error) return fail(dbMessage(error, "Couldn't move it. Try again."))
    refresh()
    return { ok: true }
  }

  const { data: settings } = await g.db.from("content_settings").select("timezone").eq("client_id", clientId).maybeSingle()
  const tz = settings?.timezone ?? "America/Phoenix"

  if (kind === "article") {
    const article = await getArticle(clientId, id)
    if (!article) return fail("Unknown article.")
    const time = article.publishAt ? utcToZoned(article.publishAt, tz).time : "09:00"
    const when = zonedToUtc(day, time, tz)
    if (!when) return fail("That day doesn't exist in the client's time zone.")
    const { error } = await g.db.rpc("reschedule_content", { p_kind: "article", p_id: id, p_when: when })
    if (error) return fail(dbMessage(error, "Couldn't move it. Try again."))
    refresh()
    return { ok: true }
  }

  const post = await getPost(clientId, id)
  if (!post) return fail("Unknown post.")
  const time = post.scheduledFor ? utcToZoned(post.scheduledFor, tz).time : "09:00"
  const when = zonedToUtc(day, time, tz)
  if (!when) return fail("That day doesn't exist in the client's time zone.")

  if (post.status === "scheduled") {
    if (Date.parse(when) < Date.now() + 2 * 60 * 1000) return fail("That time has passed. Pick a day ahead, or open the post to publish it now.")
    const input: PostInput = {
      id: post.id,
      title: post.title,
      content: post.content,
      mediaIds: post.mediaIds,
      scheduledFor: when,
      timezone: post.timezone ?? tz,
      targets: post.targets
        .filter((t) => t.socialAccountId)
        .map((t) => ({ socialAccountId: t.socialAccountId!, customContent: t.customContent, customMediaIds: t.customMediaIds, settings: t.settings })),
    }
    const r = await savePost(clientId, input)
    if (!r.ok) return fail(r.error)
    if (r.data.warning) return fail(r.data.warning)
    return { ok: true }
  }
  const { error } = await g.db.rpc("reschedule_content", { p_kind: "post", p_id: id, p_when: when })
  if (error) return fail(dbMessage(error, "Couldn't move it. Try again."))
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Monthly plan
// ---------------------------------------------------------------------------

export type IdeaInput = {
  id?: string | null
  kind: IdeaKind
  title: string
  /** YYYY-MM-01 */
  month: string
  plannedOn: string | null
  keywordId: string | null
  assigneeId: string | null
  labelId: string | null
  note: string | null
}

export async function saveIdea(clientId: string, input: IdeaInput): Promise<ActionResult<{ id: string }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(clientId)) return fail("Unknown client.")
  if (!(IDEA_KINDS as readonly string[]).includes(input.kind)) return fail("Pick what it is.")
  if (!isDay(input.month)) return fail("Pick the month.")
  const { data, error } = await g.db.rpc("save_content_idea", {
    p_client_id: clientId,
    p: {
      id: isUuid(input.id) ? input.id : null,
      kind: input.kind,
      title: String(input.title ?? "").slice(0, 300),
      month: input.month,
      planned_on: isDay(input.plannedOn) ? input.plannedOn : null,
      keyword_id: isUuid(input.keywordId) ? input.keywordId : null,
      assignee_id: isUuid(input.assigneeId) ? input.assigneeId : null,
      label_id: isUuid(input.labelId) ? input.labelId : null,
      note: input.note ? String(input.note).slice(0, 1200) : null,
    } as Json,
  })
  if (error) return fail(dbMessage(error, "Couldn't save the idea. Try again."))
  refresh()
  return { ok: true, data: { id: data as string } }
}

export async function deleteIdea(ideaId: string): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(ideaId)) return fail("Unknown idea.")
  const { error } = await g.db.rpc("delete_content_idea", { p_id: ideaId })
  if (error) return fail(dbMessage(error, "Couldn't delete the idea. Try again."))
  refresh()
  return { ok: true }
}

/**
 * Turns an idea into a real draft (an article, or a post) and ties the two together. The draft
 * takes the idea's title, day, keyword, label and owner. Returns where to open it.
 */
export async function startIdea(ideaId: string): Promise<ActionResult<{ kind: "post" | "article"; id: string }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(ideaId)) return fail("Unknown idea.")
  const { data: idea } = await g.db
    .from("content_ideas")
    .select("id, client_id, kind, title, planned_on, keyword_id, post_id, article_id, keyword:keywords(phrase)")
    .eq("id", ideaId)
    .maybeSingle()
  if (!idea) return fail("Unknown idea.")
  if (idea.post_id) return { ok: true, data: { kind: "post", id: idea.post_id } }
  if (idea.article_id) return { ok: true, data: { kind: "article", id: idea.article_id } }

  const { data: settings } = await g.db.from("content_settings").select("*").eq("client_id", idea.client_id).maybeSingle()
  const tz = settings?.timezone ?? "America/Phoenix"
  const when = idea.planned_on ? zonedToUtc(idea.planned_on, "09:00", tz) : null

  if (idea.kind === "article") {
    const siteKind = settings?.site_kind === "git" ? "git" : settings?.site_kind === "wp_connector" ? "wp_connector" : "wordpress"
    const r = await saveArticle(idea.client_id, {
      title: idea.title,
      slug: null,
      bodyHtml: "",
      excerpt: null,
      tags: siteKind === "git" ? (settings?.git_default_tags ?? []) : (settings?.wp_default_tags ?? []),
      featuredMediaId: null,
      seoTitle: null,
      metaDescription: null,
      focusKeyword: (idea.keyword as { phrase: string } | null)?.phrase ?? null,
      keywordId: idea.keyword_id,
      topic: null,
      author: siteKind === "wordpress" ? (settings?.wp_default_author ?? null) : null,
      publishAt: when,
      siteKind,
      gitConnectionId: siteKind === "git" ? (settings?.git_connection_id ?? null) : null,
      wpConnectionId: siteKind === "wp_connector" ? (settings?.wp_connector_connection_id ?? null) : null,
      ...(siteKind === "wp_connector" ? { wpCategories: settings?.wp_default_categories ?? [] } : {}),
      authorName: siteKind === "git" ? (settings?.git_default_author ?? null) : null,
    })
    if (!r.ok) return fail(r.error)
    const { error } = await g.db.rpc("link_content_idea", { p_id: ideaId, p_kind: "article", p_item: r.data.id })
    if (error) return fail(dbMessage(error, "The draft was made, but the idea couldn't be tied to it."))
    refresh()
    return { ok: true, data: { kind: "article", id: r.data.id } }
  }

  // A Google post starts with the client's Google accounts picked; a social post with none.
  let targets: PostInput["targets"] = []
  if (idea.kind === "gbp_post") {
    const { data: accounts } = await g.db
      .from("social_accounts")
      .select("id")
      .eq("client_id", idea.client_id)
      .eq("platform", "googlebusiness")
      .eq("status", "connected")
    targets = (accounts ?? []).map((a) => ({
      socialAccountId: a.id,
      customContent: null,
      customMediaIds: null,
      settings: settings?.default_cta_url ? { ctaType: "LEARN_MORE", ctaUrl: settings.default_cta_url } : {},
    }))
  }
  const r = await savePost(idea.client_id, { title: idea.title.slice(0, 120), content: "", mediaIds: [], scheduledFor: when, timezone: tz, targets }, { quiet: true })
  if (!r.ok) return fail(r.error)
  const { error } = await g.db.rpc("link_content_idea", { p_id: ideaId, p_kind: "post", p_item: r.data.id })
  if (error) return fail(dbMessage(error, "The draft was made, but the idea couldn't be tied to it."))
  refresh()
  return { ok: true, data: { kind: "post", id: r.data.id } }
}

// ---------------------------------------------------------------------------
// Many posts at once
// ---------------------------------------------------------------------------

export async function bulkUpdatePosts(
  clientId: string,
  ids: string[],
  change: { labelId?: string | null; assigneeId?: string | null; shiftDays?: number; delete?: boolean },
): Promise<ActionResult<{ changed: number }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  const list = (ids ?? []).filter(isUuid).slice(0, 200)
  if (!isUuid(clientId) || !list.length) return fail("Pick at least one post.")
  const p: Record<string, unknown> = {}
  if ("labelId" in change) p.label_id = isUuid(change.labelId) ? change.labelId : null
  if ("assigneeId" in change) p.assignee_id = isUuid(change.assigneeId) ? change.assigneeId : null
  if (Number.isInteger(change.shiftDays) && change.shiftDays !== 0) p.shift_days = change.shiftDays
  if (change.delete) p.delete = true
  if (!Object.keys(p).length) return fail("Nothing to change.")
  const { data, error } = await g.db.rpc("bulk_update_content_posts", { p_client_id: clientId, p_ids: list, p: p as Json })
  if (error) return fail(dbMessage(error, "Couldn't change the posts. Try again."))
  refresh()
  return { ok: true, data: { changed: Number(data ?? 0) } }
}

/** Makes dated draft copies of a post, a week or a month apart. */
export async function repeatPost(postId: string, every: "week" | "month", count: number): Promise<ActionResult<{ made: number }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(postId)) return fail("Save the post first.")
  const { data, error } = await g.db.rpc("repeat_content_post", { p_id: postId, p_every: every, p_count: Math.round(Number(count) || 0) })
  if (error) return fail(dbMessage(error, "Couldn't make the copies. Try again."))
  refresh()
  return { ok: true, data: { made: Number(data ?? 0) } }
}

export type ImportRow = { date: string; time: string; text: string; platforms: string[]; title?: string | null }

/**
 * Imports rows (from a CSV the browser parsed) as drafts. Nothing is scheduled or sent: every
 * row becomes a normal draft a person checks. Rows that can't be saved are named, the rest go in.
 */
export async function importPosts(clientId: string, rows: ImportRow[]): Promise<ActionResult<{ made: number; problems: string[] }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(clientId)) return fail("Unknown client.")
  const list = (rows ?? []).slice(0, 200)
  if (!list.length) return fail("The file has no rows.")
  const [{ data: settings }, { data: accounts }] = await Promise.all([
    g.db.from("content_settings").select("timezone, default_cta_url").eq("client_id", clientId).maybeSingle(),
    g.db.from("social_accounts").select("id, platform").eq("client_id", clientId).eq("status", "connected"),
  ])
  const tz = settings?.timezone ?? "America/Phoenix"
  const byPlatform = new Map<string, string[]>()
  for (const a of accounts ?? []) {
    if (a.platform === "wordpress" || a.platform === "googlesearchconsole" || BLOCKED_PLATFORMS.has(a.platform)) continue
    byPlatform.set(a.platform, [...(byPlatform.get(a.platform) ?? []), a.id])
  }
  const alias: Record<string, string> = { google: "googlebusiness", gbp: "googlebusiness", "google business": "googlebusiness", fb: "facebook", ig: "instagram", li: "linkedin", yt: "youtube" }
  let made = 0
  const problems: string[] = []
  for (const [i, row] of list.entries()) {
    const n = i + 2 // the row number in the file (1 is the header)
    const text = String(row.text ?? "").trim()
    if (!text) {
      problems.push(`Row ${n}: no text.`)
      continue
    }
    const date = String(row.date ?? "").trim()
    const time = /^\d{1,2}:\d{2}$/.test(String(row.time ?? "").trim()) ? String(row.time).trim().padStart(5, "0") : "09:00"
    if (date && !isDay(date)) {
      problems.push(`Row ${n}: the date must look like 2027-01-31.`)
      continue
    }
    const wanted = (row.platforms ?? []).map((p) => String(p).trim().toLowerCase()).filter(Boolean).map((p) => alias[p] ?? p)
    const unknown = wanted.filter((p) => !byPlatform.has(p))
    const targets = [...new Set(wanted.flatMap((p) => byPlatform.get(p) ?? []))].map((id) => {
      const google = (accounts ?? []).find((a) => a.id === id)?.platform === "googlebusiness"
      return {
        socialAccountId: id,
        customContent: null,
        customMediaIds: null,
        settings: google && settings?.default_cta_url ? { ctaType: "LEARN_MORE", ctaUrl: settings.default_cta_url } : {},
      }
    })
    const r = await savePost(
      clientId,
      { title: row.title ? String(row.title).slice(0, 120) : null, content: text, mediaIds: [], scheduledFor: date ? zonedToUtc(date, time, tz) : null, timezone: tz, targets },
      { quiet: true },
    )
    if (!r.ok) problems.push(`Row ${n}: ${r.error}`)
    else {
      made++
      if (unknown.length) problems.push(`Row ${n}: saved, but ${unknown.join(", ")} isn't a connected platform for this client.`)
    }
  }
  refresh()
  return { ok: true, data: { made, problems: problems.slice(0, 50) } }
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export async function addComment(kind: "post" | "article" | "idea", id: string, body: string, visibility: "internal" | "client"): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(id)) return fail("Save it first, then add a note.")
  const { error } = await g.db.rpc("add_content_comment", { p_kind: kind, p_id: id, p_body: String(body ?? "").slice(0, 4200), p_visibility: visibility })
  if (error) return fail(dbMessage(error, "Couldn't add the note. Try again."))
  refresh()
  return { ok: true }
}

export async function resolveComment(commentId: string, done: boolean): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(commentId)) return fail("Unknown note.")
  const { error } = await g.db.rpc("resolve_content_comment", { p_id: commentId, p_done: Boolean(done) })
  if (error) return fail(dbMessage(error, "Couldn't change the note. Try again."))
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Client approval
// ---------------------------------------------------------------------------

/**
 * Sends drafts to the client for approval and emails them their private link. `email: false`
 * only marks the items as waiting (the person shares the link themself).
 */
export async function requestApproval(
  clientId: string,
  items: { posts?: string[]; articles?: string[] },
  opts: { email?: boolean } = {},
): Promise<ActionResult<{ waiting: number; emailed: boolean; link: string | null; note: string | null }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(clientId)) return fail("Unknown client.")
  const posts = (items.posts ?? []).filter(isUuid).slice(0, 100)
  const articles = (items.articles ?? []).filter(isUuid).slice(0, 100)
  if (!posts.length && !articles.length) return fail("Pick what the client should see.")
  const { data, error } = await g.db.rpc("request_content_approval", { p_client_id: clientId, p_posts: posts, p_articles: articles })
  if (error) return fail(dbMessage(error, "Couldn't send it for approval. Try again."))
  let mail: { sent: boolean; link: string | null; note: string | null } = { sent: false, link: null, note: null }
  if (opts.email !== false && hasSupabaseSecretKey()) {
    mail = await sendApprovalEmail(createSupabaseAdminClient() as unknown as Db, clientId, await requestOrigin())
  } else if (opts.email !== false) {
    mail.note = "The server can't send email right now. Share the client's private link yourself."
  }
  refresh()
  return { ok: true, data: { waiting: Number(data ?? 0), emailed: mail.sent, link: mail.link, note: mail.note } }
}

export async function withdrawApproval(kind: "post" | "article", id: string): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(id)) return fail("Unknown item.")
  const { error } = await g.db.rpc("withdraw_content_approval", { p_kind: kind, p_id: id })
  if (error) return fail(dbMessage(error, "Couldn't take it back. Try again."))
  refresh()
  return { ok: true }
}

/** Admins and account managers approve in the client's place (written to history). */
export async function skipApproval(kind: "post" | "article", id: string): Promise<ActionResult> {
  const g = await guard("content.approve_skip")
  if ("error" in g) return fail(g.error)
  if (!isUuid(id)) return fail("Unknown item.")
  const { error } = await g.db.rpc("skip_content_approval", { p_kind: kind, p_id: id })
  if (error) return fail(dbMessage(error, "Couldn't approve it. Try again."))
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Saved text
// ---------------------------------------------------------------------------

export async function saveSnippet(input: {
  id?: string | null
  /** null saves it for the whole agency (admins and account managers). */
  clientId: string | null
  kind: SnippetKind
  name: string
  body: string
}): Promise<ActionResult<{ id: string }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!(SNIPPET_KINDS as readonly string[]).includes(input.kind)) return fail("Pick what kind of text it is.")
  const { data, error } = await g.db.rpc("save_content_snippet", {
    p: {
      id: isUuid(input.id) ? input.id : null,
      client_id: isUuid(input.clientId) ? input.clientId : null,
      kind: input.kind,
      name: String(input.name ?? "").slice(0, 100),
      body: String(input.body ?? "").slice(0, 5200),
    } as Json,
  })
  if (error) return fail(dbMessage(error, "Couldn't save the text. Try again."))
  refresh()
  return { ok: true, data: { id: data as string } }
}

export async function deleteSnippet(snippetId: string): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(snippetId)) return fail("Unknown saved text.")
  const { error } = await g.db.rpc("delete_content_snippet", { p_id: snippetId })
  if (error) return fail(dbMessage(error, "Couldn't delete it. Try again."))
  refresh()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Media tags, settings, history
// ---------------------------------------------------------------------------

export async function setMediaTags(mediaId: string, tags: string[]): Promise<ActionResult<{ tags: string[] }>> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(mediaId)) return fail("Unknown file.")
  const { data, error } = await g.db.rpc("set_content_media_tags", { p_id: mediaId, p_tags: (tags ?? []).map((t) => String(t).slice(0, 40)).slice(0, 30) })
  if (error) return fail(dbMessage(error, "Couldn't save the tags. Try again."))
  refresh()
  return { ok: true, data: { tags: (data as string[]) ?? [] } }
}

export type UpgradeSettingsInput = {
  approvalPosts?: "off" | "optional" | "required"
  approvalArticles?: "off" | "optional" | "required"
  approvalOverdue?: "hold" | "publish"
  voice?: string | null
  voiceAvoid?: string | null
  utmEnabled?: boolean
  utmCampaign?: string | null
}

export async function saveUpgradeSettings(clientId: string, input: UpgradeSettingsInput): Promise<ActionResult> {
  const g = await guard("content.settings")
  if ("error" in g) return fail(g.error)
  if (!isUuid(clientId)) return fail("Unknown client.")
  const p: Record<string, unknown> = {}
  if (input.approvalPosts) p.approval_posts = input.approvalPosts
  if (input.approvalArticles) p.approval_articles = input.approvalArticles
  if (input.approvalOverdue) p.approval_overdue = input.approvalOverdue
  if ("voice" in input) p.voice = input.voice ?? ""
  if ("voiceAvoid" in input) p.voice_avoid = input.voiceAvoid ?? ""
  if ("utmEnabled" in input) p.utm_enabled = Boolean(input.utmEnabled)
  if ("utmCampaign" in input) p.utm_campaign = input.utmCampaign ?? ""
  const { error } = await g.db.rpc("save_content_upgrade_settings", { p_client_id: clientId, p: p as Json })
  if (error) return fail(dbMessage(error, "Couldn't save the settings. Try again."))
  refresh()
  return { ok: true }
}

/**
 * Brings an older version back as the current draft text. It is a normal save, so it gets its
 * own version and (for an approved draft) asks the client again.
 */
export async function restoreVersion(kind: "post" | "article", clientId: string, versionId: number): Promise<ActionResult> {
  const g = await guard("content.write")
  if ("error" in g) return fail(g.error)
  if (!isUuid(clientId) || !Number.isInteger(versionId)) return fail("Unknown version.")
  const { data: v } = await g.db.from("content_versions").select("post_id, article_id, snapshot, client_id").eq("id", versionId).maybeSingle()
  if (!v || v.client_id !== clientId) return fail("Unknown version.")
  const s = (v.snapshot ?? {}) as Record<string, unknown>

  if (kind === "post" && v.post_id) {
    const post = await getPost(clientId, v.post_id)
    if (!post) return fail("Unknown post.")
    if (post.status !== "draft" && post.status !== "cancelled") return fail("Only a draft can go back to an older version. Cancel a scheduled post first.")
    const r = await savePost(clientId, {
      id: post.id,
      title: typeof s.title === "string" ? s.title : null,
      content: String(s.content ?? ""),
      mediaIds: Array.isArray(s.media_ids) ? (s.media_ids as unknown[]).filter(isUuid) : post.mediaIds,
      scheduledFor: post.scheduledFor,
      timezone: post.timezone ?? "America/Phoenix",
      targets: post.targets
        .filter((t) => t.socialAccountId)
        .map((t) => ({ socialAccountId: t.socialAccountId!, customContent: t.customContent, customMediaIds: t.customMediaIds, settings: t.settings })),
    })
    return r.ok ? { ok: true } : fail(r.error)
  }
  if (kind === "article" && v.article_id) {
    const a = await getArticle(clientId, v.article_id)
    if (!a) return fail("Unknown article.")
    if (a.status !== "draft") return fail("Only a draft can go back to an older version.")
    const str = (k: string, fallback: string | null) => (typeof s[k] === "string" ? (s[k] as string) : fallback)
    const r = await saveArticle(clientId, {
      id: a.id,
      title: str("title", a.title) ?? "",
      slug: str("slug", a.slug),
      bodyHtml: str("body_html", a.bodyHtml) ?? "",
      excerpt: str("excerpt", a.excerpt),
      tags: Array.isArray(s.tags) ? (s.tags as unknown[]).map(String).slice(0, 20) : a.tags,
      featuredMediaId: a.featuredMediaId,
      seoTitle: str("seo_title", a.seoTitle),
      metaDescription: str("meta_description", a.metaDescription),
      focusKeyword: str("focus_keyword", a.focusKeyword),
      keywordId: a.keywordId,
      topic: a.topic,
      author: a.author,
      publishAt: a.publishAt,
      siteKind: a.siteKind,
      gitConnectionId: a.gitConnectionId,
      wpConnectionId: a.wpConnectionId,
      ...(a.siteKind === "wp_connector" ? { wpCategories: a.wpCategories } : {}),
      authorName: a.authorName,
    })
    if (!r.ok) return fail(r.error)
    refresh()
    return { ok: true }
  }
  return fail("Unknown version.")
}
