import "server-only"

import { z } from "zod"

import { request as send, ZernioError } from "./client"
import { isAllowedContentCall, PAID_PLATFORMS } from "./content-guard"
import {
  articleFields,
  blogFields,
  zArticleEnvelope,
  zArticlesList,
  zBlogsList,
  zConnectedAccount,
  zOk,
  zPostEnvelope,
  zPostsList,
  zPresign,
  zValidation,
  type ZernioPost,
} from "./content-schemas"

/**
 * Zernio calls for the Content page: posts, media, blogs (docs/plans/content/02-zernio-api.md).
 * Writes never retry automatically; the Idempotency-Key makes a manual retry safe.
 */

/**
 * Every call below goes through this: only paths on the Content allow-list (all included in
 * Zernio's per-account price) are sent. See content-guard.ts.
 */
const request: typeof send = (method, path, ...rest) => {
  if (!isAllowedContentCall(method, path)) {
    throw new Error(`Content may not call Zernio ${method} ${path}: it is not on the free allow-list.`)
  }
  return send(method, path, ...rest)
}

/** A post body must never name a platform Zernio charges per post for (X). */
function assertFreePlatforms(body: { platforms?: { platform: string }[] }) {
  const paid = (body.platforms ?? []).find((p) => PAID_PLATFORMS.has(p.platform))
  if (paid) throw new Error("Posting to X isn't available here: X charges for every post.")
}

const PUBLISH_TIMEOUT_MS = 60_000
const enc = encodeURIComponent

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

export type ZernioMediaItem = { type: "image" | "video" | "document"; url: string; altText?: string; thumbnail?: string }

export type ZernioPlatformEntry = {
  platform: string
  accountId: string
  customContent?: string
  customMedia?: ZernioMediaItem[]
  platformSpecificData?: Record<string, unknown>
}

export type ZernioPostBody = {
  content: string
  mediaItems?: ZernioMediaItem[]
  platforms: ZernioPlatformEntry[]
  scheduledFor?: string
  timezone?: string
  publishNow?: boolean
  isDraft?: boolean
  metadata?: Record<string, string>
  externalId?: string
  tiktokSettings?: Record<string, unknown>
}

export function createPost(body: ZernioPostBody, idempotencyKey: string): Promise<ZernioPost> {
  assertFreePlatforms(body)
  return request("POST", "/posts", zPostEnvelope, {
    body,
    idempotencyKey,
    timeoutMs: body.publishNow ? PUBLISH_TIMEOUT_MS : undefined,
  })
}

export function updatePost(id: string, body: Partial<ZernioPostBody>, idempotencyKey: string): Promise<ZernioPost> {
  assertFreePlatforms(body)
  return request("PUT", `/posts/${enc(id)}`, zPostEnvelope, { body, idempotencyKey })
}

export async function deletePost(id: string) {
  try {
    await request("DELETE", `/posts/${enc(id)}`, zOk)
  } catch (error) {
    if (error instanceof ZernioError && error.status === 404) return
    throw error
  }
}

export function retryPost(id: string, idempotencyKey: string): Promise<ZernioPost> {
  return request("POST", `/posts/${enc(id)}/retry`, zPostEnvelope, {
    idempotencyKey,
    timeoutMs: PUBLISH_TIMEOUT_MS,
  })
}

/** Changes the text of a published post on one platform (where the platform allows it). */
export function editPublished(id: string, input: { platform: string; accountId: string; content: string }) {
  return request("POST", `/posts/${enc(id)}/edit`, zOk, { body: input, timeoutMs: PUBLISH_TIMEOUT_MS })
}

/** Takes a published post down from one platform. */
export function unpublishPost(id: string, input: { platform: string; accountId: string }) {
  return request("POST", `/posts/${enc(id)}/unpublish`, zOk, { body: input, timeoutMs: PUBLISH_TIMEOUT_MS })
}

export function getPost(id: string): Promise<ZernioPost> {
  return request("GET", `/posts/${enc(id)}`, zPostEnvelope)
}

export async function findPostsByExternalId(externalId: string): Promise<ZernioPost[]> {
  const result = await request("GET", "/posts", zPostsList, { query: { externalId, limit: 10 } })
  return result.posts ?? []
}

export function validatePost(body: ZernioPostBody) {
  return request("POST", "/tools/validate/post", zValidation, { body })
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export function presignMedia(input: { filename: string; contentType: string; size: number }) {
  return request("POST", "/media/presign", zPresign, { body: input })
}

// ---------------------------------------------------------------------------
// WordPress: connect and the Blogs API
// ---------------------------------------------------------------------------

/** Self-hosted WordPress with an application password. Zernio checks and stores it; we don't. */
export async function connectWordPressToken(input: {
  profileId: string
  siteUrl: string
  username: string
  applicationPassword: string
}): Promise<{ accountId: string | null }> {
  const result = await request("POST", "/connect/wordpress/token", zConnectedAccount, {
    body: input,
    timeoutMs: 30_000,
  })
  return { accountId: result.account?._id ?? null }
}

export async function listBlogs(accountId: string) {
  const blogs = await request("GET", `/accounts/${enc(accountId)}/blogs`, zBlogsList)
  return blogs.map(blogFields).filter((b): b is { id: string; name: string; url: string | null } => Boolean(b.id))
}

export type ArticleBody = {
  title?: string
  bodyHtml?: string
  handle?: string
  tags?: string[]
  author?: string
  excerpt?: string
  image?: { url: string }
  isPublished?: boolean
  publishDate?: string
}

const articlesPath = (accountId: string, blogId: string) => `/accounts/${enc(accountId)}/blogs/${enc(blogId)}/articles`

export async function createArticle(accountId: string, blogId: string, body: ArticleBody, idempotencyKey: string) {
  const a = await request("POST", articlesPath(accountId, blogId), zArticleEnvelope, {
    body,
    idempotencyKey,
    timeoutMs: PUBLISH_TIMEOUT_MS,
  })
  return articleFields(a)
}

export async function updateArticle(accountId: string, blogId: string, articleId: string, body: ArticleBody) {
  const a = await request("PATCH", `${articlesPath(accountId, blogId)}/${enc(articleId)}`, zArticleEnvelope, {
    body,
    timeoutMs: PUBLISH_TIMEOUT_MS,
  })
  return articleFields(a)
}

export async function deleteArticle(accountId: string, blogId: string, articleId: string) {
  try {
    await request("DELETE", `${articlesPath(accountId, blogId)}/${enc(articleId)}`, zOk, { timeoutMs: 30_000 })
  } catch (error) {
    if (error instanceof ZernioError && error.status === 404) return
    throw error
  }
}

export async function getArticle(accountId: string, blogId: string, articleId: string) {
  return articleFields(await request("GET", `${articlesPath(accountId, blogId)}/${enc(articleId)}`, zArticleEnvelope))
}

/** After a 502 the article may exist anyway: look it up by its slug. */
export async function findArticleByHandle(accountId: string, blogId: string, handle: string) {
  const list = await request("GET", articlesPath(accountId, blogId), zArticlesList, { query: { handle, limit: 5 } })
  const hit = list.map(articleFields).find((a) => a.id)
  return hit ?? null
}

// ---------------------------------------------------------------------------
// Post results and best times (docs/plans/content-upgrade/00-plan.md, features 7 and 13)
// Included in Zernio's per-account price. X is never read: it bills every read.
// ---------------------------------------------------------------------------

const zLoose = z.looseObject({})

/** A platform list without X, or null when nothing is left to ask for. */
const freePlatforms = (platforms: string[]) => {
  const list = [...new Set(platforms)].filter((p) => !PAID_PLATFORMS.has(p) && p !== "googlebusiness")
  return list.length ? list.join(",") : null
}

/**
 * The results of one post, as Zernio returns them (parsed loosely by the caller: the exact
 * shape is confirmed in the phase 0 check). Null when no platform of the post can be read for free.
 */
export async function getPostAnalytics(zernioPostId: string, platforms: string[]): Promise<Record<string, unknown> | null> {
  const platform = freePlatforms(platforms)
  if (!platform) return null
  return (await request("GET", "/analytics", zLoose, { query: { postId: zernioPostId, platform } })) as Record<string, unknown>
}

/** Best posting slots for a client's profile: day of week (0 = Monday) and hour, both UTC. */
export async function getBestTimes(profileId: string, platforms: string[]): Promise<Record<string, unknown> | null> {
  const platform = freePlatforms(platforms)
  if (!platform) return null
  return (await request("GET", "/analytics/best-time", zLoose, { query: { profileId, platform } })) as Record<string, unknown>
}
