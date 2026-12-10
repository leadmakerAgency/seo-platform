"use server"

import { refresh } from "next/cache"

import type { Db } from "@/features/connections/sync"
import type { ActionResult } from "@/features/tasks/schemas"
import { ClaudeError } from "@/lib/ai/claude"
import { PermissionError, requirePermission } from "@/lib/auth"
import { hasAnthropicKey } from "@/lib/env.server"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { savePost } from "./actions"
import { brandOf, draftArticle, outlineArticle, repurposeArticle, seoFields, writePosts, type Brand } from "./ai"
import { BLOCKED_PLATFORMS, PLATFORM_RULES, type PostPlatform } from "./constants"
import { getArticle } from "./queries"

/**
 * AI drafting for the Content page. Each action checks the person (content.write), then
 * Content's own daily cap and the shared AI budget in the database (content_ai_problem), and
 * only then calls Claude. Results are drafts: nothing is scheduled or published here.
 */

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })
const isPlatform = (p: string): p is PostPlatform => p in PLATFORM_RULES && !BLOCKED_PLATFORMS.has(p)

type Ready = { db: Db; admin: Db; brand: Brand }

/** Permission, key, daily cap and budget. Returns the clients to use, or why it can't run. */
async function ready(clientId: string): Promise<Ready | { error: string }> {
  try {
    await requirePermission("content.write")
  } catch (error) {
    if (error instanceof PermissionError) return { error: error.message }
    throw error
  }
  if (!isUuid(clientId)) return { error: "Unknown client." }
  if (!hasAnthropicKey()) return { error: "AI drafts need ANTHROPIC_API_KEY. An admin can add it." }
  if (!hasSupabaseSecretKey()) return { error: "The server is missing SUPABASE_SECRET_KEY, so AI calls can't be recorded." }
  const db = (await createSupabaseServerClient()) as unknown as Db
  // Runs as the person: checks they may write for this client, the cap and the budget.
  const { data: problem, error } = await db.rpc("content_ai_problem", { p_client_id: clientId })
  if (error) return { error: error.code === "42501" ? error.message : "Couldn't check the AI budget. Try again." }
  if (problem) return { error: problem as string }
  const admin = createSupabaseAdminClient() as unknown as Db
  return { db, admin, brand: await brandOf(admin, clientId) }
}

const aiError = (e: unknown) =>
  e instanceof ClaudeError
    ? e.kind === "refused"
      ? "Claude declined to write this. Change the wording and try again."
      : e.kind === "invalid_output"
        ? "Claude's draft came back unusable. Try again."
        : "Claude didn't answer. Try again in a moment."
    : "The draft didn't work. Try again."

/** The main text of a post from a short brief, plus a version per picked platform. */
export async function aiWritePost(
  clientId: string,
  input: { brief: string; platforms: string[] },
): Promise<ActionResult<{ main: string; perPlatform: Partial<Record<PostPlatform, string>> }>> {
  const r = await ready(clientId)
  if ("error" in r) return fail(r.error)
  const brief = String(input.brief ?? "").trim()
  if (brief.length < 8) return fail("Say in a sentence what the post is about.")
  try {
    const out = await writePosts({ db: r.admin, clientId }, r.brand, { brief, base: null, link: r.brand.website }, (input.platforms ?? []).filter(isPlatform))
    return { ok: true, data: out }
  } catch (e) {
    console.error("[content] ai post draft failed", e)
    return fail(aiError(e))
  }
}

/** The post that is in the composer, reworked for each picked platform. */
export async function aiPostVariants(
  clientId: string,
  input: { text: string; platforms: string[] },
): Promise<ActionResult<{ perPlatform: Partial<Record<PostPlatform, string>> }>> {
  const r = await ready(clientId)
  if ("error" in r) return fail(r.error)
  const text = String(input.text ?? "").trim()
  const platforms = (input.platforms ?? []).filter(isPlatform)
  if (text.length < 20) return fail("Write the post first, then adapt it.")
  if (!platforms.length) return fail("Pick the accounts first.")
  try {
    const out = await writePosts({ db: r.admin, clientId }, r.brand, { brief: "", base: text, link: null }, platforms)
    return { ok: true, data: { perPlatform: out.perPlatform } }
  } catch (e) {
    console.error("[content] ai post variants failed", e)
    return fail(aiError(e))
  }
}

/**
 * Turns an article into draft posts: one for the client's Google profiles and one for their
 * other connected accounts (each account with its own text). They land as drafts on the plan;
 * a person checks and schedules them. Returns the new posts.
 */
export async function aiPostsFromArticle(clientId: string, articleId: string): Promise<ActionResult<{ posts: string[] }>> {
  const r = await ready(clientId)
  if ("error" in r) return fail(r.error)
  const article = isUuid(articleId) ? await getArticle(clientId, articleId) : null
  if (!article) return fail("Save the article first.")
  if (article.wordCount < 150) return fail("Write more of the article first (150 words or more).")

  const { data: accounts } = await r.db
    .from("social_accounts")
    .select("id, platform")
    .eq("client_id", clientId)
    .eq("status", "connected")
  const usable = (accounts ?? []).filter((a) => isPlatform(a.platform))
  if (!usable.length) return fail("Connect a social account or Google Business Profile first.")
  // Platforms that need an image or a video are skipped: the draft has no file yet.
  const writable = usable.filter((a) => !PLATFORM_RULES[a.platform as PostPlatform].needsVideo)
  const platforms = [...new Set(writable.map((a) => a.platform as PostPlatform))]

  const url = article.status === "published" ? (article.liveUrl ?? article.wpUrl ?? null) : null
  let texts: Partial<Record<PostPlatform, string>>
  try {
    texts = await repurposeArticle({ db: r.admin, clientId, ref: article.id }, r.brand, { title: article.title, html: article.bodyHtml, url }, platforms)
  } catch (e) {
    console.error("[content] ai repurpose failed", e)
    return fail(aiError(e))
  }

  const { data: settings } = await r.db.from("content_settings").select("timezone, default_cta_url").eq("client_id", clientId).maybeSingle()
  const tz = settings?.timezone ?? "America/Phoenix"
  const made: string[] = []
  const google = writable.filter((a) => a.platform === "googlebusiness")
  const social = writable.filter((a) => a.platform !== "googlebusiness" && texts[a.platform as PostPlatform])
  const cta = url ?? settings?.default_cta_url ?? null

  if (google.length && texts.googlebusiness) {
    const p = await savePost(
      clientId,
      {
        title: `Google post: ${article.title}`.slice(0, 120),
        content: texts.googlebusiness,
        mediaIds: article.featuredMediaId ? [article.featuredMediaId] : [],
        scheduledFor: null,
        timezone: tz,
        targets: google.map((a) => ({ socialAccountId: a.id, customContent: null, customMediaIds: null, settings: cta ? { ctaType: "LEARN_MORE", ctaUrl: cta } : {} })),
      },
      { quiet: true },
    )
    if (p.ok) made.push(p.data.id)
  }
  if (social.length) {
    const first = texts[social[0].platform as PostPlatform]!
    const p = await savePost(
      clientId,
      {
        title: `Social: ${article.title}`.slice(0, 120),
        content: first,
        mediaIds: article.featuredMediaId ? [article.featuredMediaId] : [],
        scheduledFor: null,
        timezone: tz,
        targets: social.map((a) => {
          const own = texts[a.platform as PostPlatform]!
          return { socialAccountId: a.id, customContent: own === first ? null : own, customMediaIds: null, settings: {} }
        }),
      },
      { quiet: true },
    )
    if (p.ok) made.push(p.data.id)
  }
  if (!made.length) return fail("Claude wrote the posts, but they couldn't be saved. Try again.")
  refresh()
  return { ok: true, data: { posts: made } }
}

export async function aiArticleOutline(
  clientId: string,
  input: { title: string; keyword: string | null; notes: string | null },
): Promise<ActionResult<{ html: string }>> {
  const r = await ready(clientId)
  if ("error" in r) return fail(r.error)
  if (String(input.title ?? "").trim().length < 5) return fail("Give the article a working title first.")
  try {
    return { ok: true, data: { html: await outlineArticle({ db: r.admin, clientId }, r.brand, { title: input.title, keyword: input.keyword, notes: input.notes }) } }
  } catch (e) {
    console.error("[content] ai outline failed", e)
    return fail(aiError(e))
  }
}

export async function aiArticleDraft(
  clientId: string,
  input: { title: string; keyword: string | null; outlineHtml: string },
): Promise<ActionResult<{ html: string }>> {
  const r = await ready(clientId)
  if ("error" in r) return fail(r.error)
  if (String(input.title ?? "").trim().length < 5) return fail("Give the article a working title first.")
  if (!/<h2/i.test(input.outlineHtml ?? "")) return fail("Make an outline first: the draft follows its headings.")
  try {
    return { ok: true, data: { html: await draftArticle({ db: r.admin, clientId }, r.brand, { title: input.title, keyword: input.keyword, outlineHtml: input.outlineHtml }) } }
  } catch (e) {
    console.error("[content] ai article draft failed", e)
    return fail(aiError(e))
  }
}

export async function aiSeoFields(
  clientId: string,
  input: { title: string; html: string; keyword: string | null },
): Promise<ActionResult<{ seoTitle: string; metaDescription: string; excerpt: string }>> {
  const r = await ready(clientId)
  if ("error" in r) return fail(r.error)
  if (String(input.html ?? "").replace(/<[^>]*>/g, " ").trim().split(/\s+/).length < 100) return fail("Write more of the article first (100 words or more).")
  try {
    return { ok: true, data: await seoFields({ db: r.admin, clientId }, r.brand, { title: input.title, html: input.html, keyword: input.keyword }) }
  } catch (e) {
    console.error("[content] ai seo fields failed", e)
    return fail(aiError(e))
  }
}
