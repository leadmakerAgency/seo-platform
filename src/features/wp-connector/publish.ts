import "server-only"

import { createHash } from "node:crypto"

import { cleanArticleHtml, htmlToText } from "@/features/content/sanitize"
import { imageSources, rewriteImages } from "@/features/git-sites/markdown"
import type { Db } from "@/lib/dataforseo/client"
import { getSupabaseUrl } from "@/lib/env"
import type { Json } from "@/lib/supabase/database.types"
import { callConnection } from "./server"

/**
 * Publishing a Content article to a site connected with the LeadMaker Connector
 * (docs/plans/wp-connector/07-publishing.md). Images go into the site's media library first
 * (media.sideload), then post.publish / post.update sends the post with its categories, tags,
 * featured image and SEO fields. WordPress never holds a scheduled post: the content-publish
 * cron sends it when it's due. Server only, with the admin client, after the action checked
 * `content.write`; the caller holds the content_claim_send lock and passes its version.
 */

export type WpSendMode = "now" | "scheduled" | "update" | "unpublish" | "delete"

export type WpSendResult =
  | { ok: true; status: string; url: string | null }
  | { ok: false; error: string; conflict?: "changed" | "missing" }

const MAX_IMAGES = 20
const MAX_IMAGE_BYTES = 10 * 1024 * 1024

type Article = {
  id: string
  client_id: string
  title: string
  slug: string | null
  body_html: string
  excerpt: string | null
  seo_title: string | null
  meta_description: string | null
  focus_keyword: string | null
  tags: string[]
  status: string
  publish_at: string | null
  published_at: string | null
  site_kind: string
  wp_connection_id: string | null
  wp_post_id: number | null
  wp_categories: number[]
  wp_modified_gmt: string | null
  featured: {
    storage_path: string
    bytes: number
    alt_text: string | null
    title: string | null
  } | null
}

const ARTICLE_COLUMNS =
  "id, client_id, title, slug, body_html, excerpt, seo_title, meta_description, focus_keyword, tags, status, publish_at, published_at, site_kind, wp_connection_id, wp_post_id, wp_categories, wp_modified_gmt, featured:content_media!content_articles_featured_media_id_fkey(storage_path, bytes, alt_text, title)"

export async function loadWpArticle(admin: Db, id: string): Promise<Article | null> {
  const { data } = await admin
    .from("content_articles")
    .select(ARTICLE_COLUMNS)
    .eq("id", id)
    .maybeSingle()
  return (data as unknown as Article) ?? null
}

async function store(admin: Db, articleId: string, p: Record<string, unknown>) {
  await admin.rpc("wp_store_article_result", { p_article_id: articleId, p: p as Json })
}

/** A stable key for an image in our storage, so the site imports it once. */
const sourceKey = (bucket: string, path: string) =>
  createHash("sha256").update(`${bucket}/${path}`).digest("hex").slice(0, 40)

/** "content-inline" public URL → its storage path, or null for any other image. */
function inlinePath(src: string): string | null {
  const prefix = `${getSupabaseUrl().replace(/\/+$/, "")}/storage/v1/object/public/content-inline/`
  if (!src.startsWith(prefix)) return null
  const p = decodeURIComponent(src.slice(prefix.length).split(/[?#]/)[0])
  return /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+$/.test(p) ? p : null
}

/** What the site reported about a post. */
type PostAnswer = {
  id?: number
  url?: string | null
  status?: string
  modified_gmt?: string | null
}

/** One send. The lock is released on every outcome (release: true). */
export async function runWpSend(
  admin: Db,
  articleId: string,
  opts: { mode: WpSendMode; version: number; actor: string | null; force?: boolean },
): Promise<WpSendResult> {
  const { mode, version, actor } = opts
  const a = await loadWpArticle(admin, articleId)
  const fail = async (
    error: string,
    extra: Record<string, unknown> = {},
  ): Promise<WpSendResult> => {
    await store(admin, articleId, { release: true, actor, error, ...extra })
    return { ok: false, error }
  }
  if (!a || a.site_kind !== "wp_connector") return { ok: false, error: "Unknown article." }
  if (!a.wp_connection_id)
    return fail("This article's WordPress site was disconnected. Pick another site.")
  const failed =
    a.status === "draft" || a.status === "failed" || mode === "scheduled"
      ? { status: "failed" }
      : {}

  const { data: conn } = await admin
    .from("wp_connections")
    .select("id, status, scopes")
    .eq("id", a.wp_connection_id)
    .maybeSingle()
  if (!conn || conn.status === "removed")
    return fail("This article's WordPress site was disconnected. Pick another site.", failed)
  if (conn.scopes.length > 0 && !conn.scopes.includes("posts.write"))
    return fail(
      "The client switched off “Publish blog articles” in the LeadMaker Connector settings.",
      failed,
    )

  /** The post isn't there any more: the article says so, instead of staying "Published". */
  const gone = async (): Promise<WpSendResult> => {
    await admin.rpc("content_article_site_result", { p_article_id: articleId, p: { kind: "gone", release: true } })
    return { ok: false, error: "This post was deleted on the site, so it can't be updated. You can publish it again." }
  }
  const call = <T>(op: string, args: Record<string, unknown>, timeoutMs = 45_000) =>
    callConnection<T>(admin, a.wp_connection_id!, op, args, { timeoutMs })

  // ---- Delete from the site: to the WordPress trash (recoverable there).
  if (mode === "delete") {
    if (!a.wp_post_id) return fail("This article isn't on the site.")
    const r = await call("post.delete", { id: a.wp_post_id, lmc_article_id: a.id })
    // Already deleted there: done.
    if (!r.ok && r.code !== "not_found") return fail(r.message)
    await store(admin, articleId, {
      release: true,
      actor,
      status: "draft",
      event: "unpublished",
      detail: { deleted: true },
      wp_post_id: "",
      wp_modified_gmt: "",
      live_url: "",
      sent_version: "",
      error: "",
    })
    return { ok: true, status: "draft", url: null }
  }

  // ---- Unpublish: back to a WordPress draft.
  if (mode === "unpublish") {
    if (!a.wp_post_id) return fail("This article isn't on the site.")
    const r = await call<PostAnswer>("post.unpublish", { id: a.wp_post_id, lmc_article_id: a.id })
    if (!r.ok) {
      if (r.code === "not_found") return gone()
      return fail(r.message)
    }
    await store(admin, articleId, {
      release: true,
      actor,
      status: "draft",
      event: "unpublished",
      wp_modified_gmt: r.data.modified_gmt ?? "",
      error: "",
    })
    return { ok: true, status: "draft", url: null }
  }

  // ---- Publish now, scheduled (due now) or update.
  try {
    const html = cleanArticleHtml(a.body_html)
    const inline = imageSources(html)
      .map((src) => ({ src, path: inlinePath(src) }))
      .filter((x): x is { src: string; path: string } => x.path !== null)
    if ((a.featured ? 1 : 0) + inline.length > MAX_IMAGES)
      return fail(`An article can have up to ${MAX_IMAGES} images.`, failed)
    if (a.featured && a.featured.bytes > MAX_IMAGE_BYTES)
      return fail("The featured image is over 10 MB. Use a smaller one.", failed)

    // Images first: the site downloads each from our storage into its media library (once).
    const sideload = async (
      url: string,
      key: string,
      filename: string,
      alt: string | null,
      title: string | null,
    ) => {
      const r = await call<{ attachment_id?: number; url?: string | null }>(
        "media.sideload",
        { url, source_key: key, filename, alt: alt ?? "", title: title ?? "" },
        90_000,
      )
      if (!r.ok) throw new Error(`An image couldn't be added to the site: ${r.message}`)
      return r.data
    }
    let featuredId = 0
    if (a.featured) {
      const { data: signed } = await admin.storage
        .from("content-media")
        .createSignedUrl(a.featured.storage_path, 15 * 60)
      if (!signed?.signedUrl)
        throw new Error("The featured image couldn't be read from the media library.")
      const name = a.featured.storage_path.split("/").pop() ?? "image"
      const img = await sideload(
        signed.signedUrl,
        sourceKey("content-media", a.featured.storage_path),
        name,
        a.featured.alt_text,
        a.featured.title,
      )
      featuredId = img.attachment_id ?? 0
    }
    const rewrite: Record<string, string> = {}
    for (const x of inline) {
      const img = await sideload(
        x.src,
        sourceKey("content-inline", x.path),
        x.path.split("/").pop() ?? "image",
        null,
        null,
      )
      if (img.url) rewrite[x.src] = img.url
    }

    const { data: settings } = await admin
      .from("content_settings")
      .select("wp_default_categories, wp_default_tags")
      .eq("client_id", a.client_id)
      .maybeSingle()
    const date =
      mode === "update"
        ? (a.published_at ?? null)
        : mode === "scheduled" && a.publish_at
          ? a.publish_at
          : null
    const payload: Record<string, unknown> = {
      lmc_article_id: a.id,
      title: a.title.trim() || "Untitled",
      slug: a.slug ?? "",
      content_html: rewriteImages(html, rewrite),
      excerpt: a.excerpt?.trim() || htmlToText(a.body_html).slice(0, 300),
      status: "publish",
      categories: a.wp_categories.length
        ? a.wp_categories
        : (settings?.wp_default_categories ?? []),
      tags: a.tags.length ? a.tags : (settings?.wp_default_tags ?? []),
      featured_attachment_id: featuredId,
      seo: {
        title: a.seo_title ?? "",
        description: a.meta_description ?? "",
        focus_keyword: a.focus_keyword ?? "",
      },
      ...(date ? { date_gmt: date } : {}),
    }

    // A post already on the site is updated, refused when it was edited there since (unless
    // force). Gone from the site and forced ("Publish again"): published afresh; the plugin
    // brings back its copy from the trash when there is one.
    const existing = a.wp_post_id
    let r = existing
      ? await call<PostAnswer>("post.update", {
          ...payload,
          id: existing,
          ...(a.wp_modified_gmt && !opts.force ? { expect_modified_gmt: a.wp_modified_gmt } : {}),
          ...(opts.force ? { force: true } : {}),
        })
      : await call<PostAnswer>("post.publish", payload)
    if (!r.ok && r.code === "not_found" && existing && opts.force) {
      r = await call<PostAnswer>("post.publish", payload)
    }

    if (!r.ok) {
      if (r.code === "conflict") {
        await store(admin, articleId, { release: true, actor })
        return {
          ok: false,
          error: "The post was changed in WordPress since it was last sent from here.",
          conflict: "changed",
        }
      }
      if (r.code === "not_found" && existing && a.status === "published") return gone()
      if (r.code === "not_found" && existing) {
        await store(admin, articleId, { release: true, actor })
        return {
          ok: false,
          error: "The post was deleted on the site since it was published.",
          conflict: "missing",
        }
      }
      return fail(r.message, failed)
    }

    const wasLive = a.status === "published"
    await store(admin, articleId, {
      release: true,
      actor,
      status: "published",
      ...(wasLive ? { event: "edited" } : {}),
      wp_post_id: r.data.id ? String(r.data.id) : "",
      live_url: r.data.url ?? "",
      wp_modified_gmt: r.data.modified_gmt ?? "",
      sent_version: String(version),
      ...(mode === "now" ? { publish_at: null } : {}),
      error: "",
    })
    return { ok: true, status: "published", url: r.data.url ?? null }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Publishing failed."
    return fail(message, failed)
  }
}
