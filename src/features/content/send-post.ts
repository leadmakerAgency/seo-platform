import "server-only"

import type { Db } from "@/features/connections/sync"
import type { ActionResult } from "@/features/tasks/schemas"
import { hasZernioApiKey } from "@/lib/env.server"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { ZernioError } from "@/lib/zernio/client"
import { createPost, deletePost as zernioDeletePost, updatePost, validatePost } from "@/lib/zernio/content"
import { issueText, type ZernioPost } from "@/lib/zernio/content-schemas"
import { buildPostBody, sendKey, type BodyTarget } from "./body"
import { checkTarget, type Issue, type MediaLite, type PostPlatform, type TargetSettings } from "./constants"
import { sendIsUncertain, statusToStore } from "./in-flight"
import { findSentPost, pushMediaToZernio, storePost, zernioProblem } from "./server"
import { utmRule } from "./utm"

/**
 * Sending one post to Zernio. Used by the Server Actions (a person clicked) and by the
 * content-publish job (an approved post's time has come). Not a Server Action file: nothing
 * here checks who is asking, so callers must.
 */

const NOT_SET_UP = "Zernio isn't set up yet. An admin needs to add ZERNIO_API_KEY."
const NO_SERVICE = "The server is missing SUPABASE_SECRET_KEY, so it can't record what Zernio says."
export const NEEDS_APPROVAL =
  "The client hasn't approved this yet. Send it for approval first; an admin or account manager can also publish without it."

const admin = () => createSupabaseAdminClient() as unknown as Db

function ready(): string | null {
  if (!hasZernioApiKey()) return NOT_SET_UP
  if (!hasSupabaseSecretKey()) return NO_SERVICE
  return null
}

export type LoadedPost = {
  id: string
  client_id: string
  content: string
  media_ids: string[]
  status: string
  scheduled_for: string | null
  timezone: string | null
  zernio_post_id: string | null
  version: number
  targets: {
    zernio_account_id: string
    platform: string
    custom_content: string | null
    custom_media_ids: string[] | null
    settings: unknown
    account: { status: string; can_post: boolean | null } | null
  }[]
}

/** The post as the signed-in person can see it (RLS), with its accounts. */
export async function loadPost(db: Db, postId: string): Promise<LoadedPost | null> {
  const { data } = await db
    .from("content_posts")
    .select(
      "id, client_id, content, media_ids, status, scheduled_for, timezone, zernio_post_id, version, targets:content_post_targets(zernio_account_id, platform, custom_content, custom_media_ids, settings, account:social_accounts(status, can_post))",
    )
    .eq("id", postId)
    .maybeSingle()
  return (data as unknown as LoadedPost) ?? null
}

export async function localIssues(db: Db, post: LoadedPost): Promise<string[]> {
  const ids = [...new Set([...post.media_ids, ...post.targets.flatMap((t) => t.custom_media_ids ?? [])])]
  const { data: media } = ids.length
    ? await db.from("content_media").select("id, kind, mime, alt_text, width, height").in("id", ids)
    : { data: [] as { id: string; kind: MediaLite["kind"]; mime: string; alt_text: string | null; width: number | null; height: number | null }[] }
  const byId = new Map<string, MediaLite>(
    (media ?? []).map((m) => [m.id, { id: m.id, kind: m.kind, mime: m.mime, altText: m.alt_text, width: m.width, height: m.height }]),
  )
  const problems: string[] = []
  if (!post.targets.length) problems.push("Pick at least one account.")
  for (const t of post.targets) {
    const label = t.platform
    if (t.account?.status !== "connected") problems.push(`${label}: the account needs reconnecting in Connections.`)
    const items = (t.custom_media_ids ?? post.media_ids).map((id) => byId.get(id)).filter((m): m is MediaLite => Boolean(m))
    const issues: Issue[] = checkTarget(t.platform as PostPlatform, t.custom_content ?? post.content, items, (t.settings ?? {}) as TargetSettings)
    for (const i of issues) if (i.level === "error") problems.push(`${label}: ${i.message}`)
  }
  return problems
}

export async function bodyFor(post: LoadedPost, scheduledFor: string | null) {
  const ids = [...post.media_ids, ...post.targets.flatMap((t) => t.custom_media_ids ?? [])]
  const db = admin()
  const [media, { data: settings }, { data: client }] = await Promise.all([
    pushMediaToZernio(db, ids),
    db.from("content_settings").select("utm_enabled, utm_campaign").eq("client_id", post.client_id).maybeSingle(),
    db.from("clients").select("website").eq("id", post.client_id).maybeSingle(),
  ])
  const targets: BodyTarget[] = post.targets.map((t) => ({
    zernioAccountId: t.zernio_account_id,
    platform: t.platform as PostPlatform,
    customContent: t.custom_content,
    customMediaIds: t.custom_media_ids,
    settings: (t.settings ?? {}) as TargetSettings,
  }))
  return buildPostBody({
    postId: post.id,
    clientId: post.client_id,
    content: post.content,
    mediaIds: post.media_ids,
    targets,
    media,
    timezone: post.timezone ?? "America/Phoenix",
    scheduledFor,
    utm: utmRule(client?.website, Boolean(settings?.utm_enabled), settings?.utm_campaign),
  })
}

/**
 * Sends a post to Zernio: "schedule" (at its time), "now" (publish now) or "update"
 * (a scheduled post's edit). One send at a time per post (content_claim_send).
 */
export async function sendPostWith(
  /** Reads the post: the person's own client (RLS), or the service client for the job. */
  reader: Db,
  /** Who did it (history), or null for the job. */
  actor: string | null,
  postId: string,
  mode: "schedule" | "now" | "update",
  /** Called after the result is stored (Server Actions pass next/cache's refresh; the job passes nothing). */
  refresh: () => void = () => {},
): Promise<ActionResult<{ status: string }>> {
  const problem = ready()
  if (problem) return { ok: false, error: problem }
  const post = await loadPost(reader, postId)
  if (!post) return { ok: false, error: "Unknown post." }

  if (mode === "update" && post.status !== "scheduled") return { ok: false, error: "Only a scheduled post can be updated." }
  if (mode !== "update" && !["draft", "scheduled", "failed"].includes(post.status)) {
    return { ok: false, error: "This post has already gone out." }
  }
  if (mode === "schedule" || mode === "update") {
    if (!post.scheduled_for) return { ok: false, error: "Pick a date and time first." }
    if (Date.parse(post.scheduled_for) < Date.now() + 2 * 60 * 1000) return { ok: false, error: "Pick a time at least 2 minutes from now, or publish now." }
  }
  const problems = await localIssues(reader, post)
  if (problems.length) return { ok: false, error: problems.slice(0, 4).join(" ") }

  const db = admin()
  const { data: claim } = await db.rpc("content_claim_send", { p_kind: "post", p_id: postId })
  const c = claim as { ok: boolean; version: number | null; reason?: string } | null
  if (c?.reason === "approval") return { ok: false, error: NEEDS_APPROVAL }
  if (!c?.ok || !c.version) return { ok: false, error: "This post is being sent right now. Give it a moment." }
  const version = c.version

  const sent = async (result: ZernioPost): Promise<ActionResult<{ status: string }>> => {
    // "Publish now" is never "scheduled" here, also when Zernio waits to try a platform again.
    const status = mode === "now" ? (statusToStore("publishing", result.status) ?? "publishing") : result.status
    await storePost(db, postId, result, {
      release: true,
      sent_version: version,
      force: true,
      actor,
      ...(mode === "now" ? { scheduled_for: null } : {}),
      ...(status ? { status } : {}),
    })
    refresh()
    return { ok: true, data: { status: status ?? "scheduled" } }
  }

  try {
    const body = await bodyFor(post, mode === "now" ? null : post.scheduled_for)
    // Zernio's own check first (free): a refusal stops here with its words, nothing half-sent.
    const check = await validatePost(body).catch((e) => {
      console.warn("[content] Zernio validation unavailable, sending anyway", e instanceof Error ? e.message : e)
      return null
    })
    const refused = (check?.errors ?? []).map(issueText).filter(Boolean)
    if (refused.length) {
      const message = `Zernio found ${refused.length === 1 ? "a problem" : "problems"}: ${refused.slice(0, 4).join(" · ")}`
      await storePost(db, postId, null, { release: true, error: message.slice(0, 1000), actor })
      refresh()
      return { ok: false, error: message }
    }
    let result
    if (mode === "update" && post.zernio_post_id) {
      result = await updatePost(post.zernio_post_id, body, sendKey("post", postId, version, "update"))
    } else {
      // Publishing a post that was scheduled: take the scheduled one down first.
      if (post.zernio_post_id && post.status === "scheduled") await zernioDeletePost(post.zernio_post_id)
      result = await createPost(body, sendKey("post", postId, version, mode))
    }
    return await sent(result)
  } catch (error) {
    // No clear answer: Zernio may have the post all the same. Calling it failed would invite a
    // second send, so look before saying so.
    if (mode !== "update" && error instanceof ZernioError && sendIsUncertain(error.status)) {
      const found = await findSentPost(postId, post.zernio_post_id).catch(() => null)
      if (found) return await sent(found)
    }
    const message = zernioProblem(error)
    // A failed publish-now is a failed post; a refused schedule leaves the draft as it was.
    const failed = mode === "now" && !(error instanceof ZernioError && error.status >= 400 && error.status < 500)
    await storePost(db, postId, null, { release: true, error: message, actor, ...(failed ? { status: "failed", force: true } : {}) })
    console.error("[content] sending a post failed", postId, error)
    refresh()
    return { ok: false, error: message }
  }
}
