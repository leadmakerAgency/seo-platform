import "server-only"

import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabasePublicClient } from "@/lib/supabase/public"
import { cleanArticleHtml } from "./sanitize"

/**
 * What a client sees under "Content to approve" on their private link (/c/<token>). The token
 * is checked inside the database (portal_content_get), which returns only that client's items
 * that wait for them, plus their recent answers: never team notes, drafts they weren't sent, or
 * other clients. Pictures are signed for an hour, after the token passed, for those items only.
 */

export type PortalPost = {
  kind: "post"
  id: string
  text: string
  when: string | null
  approval: "pending" | "approved" | "changes_requested"
  decidedAt: string | null
  by: string | null
  note: string | null
  accounts: { platform: string; name: string | null; text: string | null; offer: string | null }[]
  images: { url: string; alt: string | null }[]
  /** Videos and PDFs are shown as a count: the preview frame is enough to recognise them. */
  moreFiles: number
}

export type PortalArticle = {
  kind: "article"
  id: string
  title: string
  excerpt: string | null
  html: string
  words: number
  when: string | null
  approval: "pending" | "approved" | "changes_requested"
  decidedAt: string | null
  by: string | null
  note: string | null
  image: string | null
}

export type PortalContent = { timezone: string; posts: PortalPost[]; articles: PortalArticle[] }

type Raw = {
  timezone?: string
  posts?: {
    id: string
    text: string | null
    when: string | null
    approval: PortalPost["approval"]
    decided_at: string | null
    by: string | null
    note: string | null
    accounts: { platform: string; name: string | null; text: string | null; settings: Record<string, unknown> | null }[] | null
    media: { id: string; kind: string; alt: string | null; path: string | null }[] | null
  }[]
  articles?: {
    id: string
    title: string | null
    excerpt: string | null
    body_html: string | null
    words: number | null
    when: string | null
    approval: PortalArticle["approval"]
    decided_at: string | null
    by: string | null
    note: string | null
    image: string | null
  }[]
}

const offerOf = (s: Record<string, unknown> | null) => {
  if (!s || (s.topicType !== "OFFER" && s.topicType !== "EVENT")) return null
  const title = typeof s.eventTitle === "string" ? s.eventTitle : ""
  const dates = [s.startDate, s.endDate].filter((d) => typeof d === "string").join(" to ")
  return `${s.topicType === "OFFER" ? "Offer" : "Event"}: ${title}${dates ? ` (${dates})` : ""}`.slice(0, 200)
}

export async function getPortalContent(token: string): Promise<PortalContent | null> {
  if (typeof token !== "string" || token.length < 32 || token.length > 200) return null
  const { data, error } = await createSupabasePublicClient().rpc("portal_content_get", { p_token: token })
  if (error || !data) return null
  const raw = data as Raw
  const posts = raw.posts ?? []
  const articles = raw.articles ?? []
  if (!posts.length && !articles.length) return { timezone: raw.timezone ?? "America/Phoenix", posts: [], articles: [] }

  // The token passed: sign the pictures of exactly these items (the paths came from the database).
  const paths = [...new Set([...posts.flatMap((p) => (p.media ?? []).map((m) => m.path)), ...articles.map((a) => a.image)].filter((p): p is string => Boolean(p)))]
  const signed = new Map<string, string>()
  if (paths.length && hasSupabaseSecretKey()) {
    const { data: urls } = await createSupabaseAdminClient().storage.from("content-media").createSignedUrls(paths.slice(0, 200), 60 * 60)
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed.set(u.path, u.signedUrl)
  }

  return {
    timezone: raw.timezone ?? "America/Phoenix",
    posts: posts.map((p) => {
      const media = p.media ?? []
      const images = media.filter((m) => m.path && signed.has(m.path)).map((m) => ({ url: signed.get(m.path!)!, alt: m.alt }))
      return {
        kind: "post" as const,
        id: p.id,
        text: p.text ?? "",
        when: p.when,
        approval: p.approval,
        decidedAt: p.decided_at,
        by: p.by,
        note: p.note,
        accounts: (p.accounts ?? []).map((a) => ({ platform: a.platform, name: a.name, text: a.text, offer: offerOf(a.settings) })),
        images,
        moreFiles: media.length - images.length,
      }
    }),
    articles: articles.map((a) => ({
      kind: "article" as const,
      id: a.id,
      title: a.title ?? "",
      excerpt: a.excerpt,
      // Cleaned again here: only what the editor makes ever reaches the client's browser.
      html: cleanArticleHtml(a.body_html ?? ""),
      words: a.words ?? 0,
      when: a.when,
      approval: a.approval,
      decidedAt: a.decided_at,
      by: a.by,
      note: a.note,
      image: a.image ? (signed.get(a.image) ?? null) : null,
    })),
  }
}
