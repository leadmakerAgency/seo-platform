import "server-only"

import { cache } from "react"

import type { Db } from "@/lib/dataforseo/client"
import { ROLE_GROUP, type SitePageType } from "@/lib/keyword-role/types"
import { createSupabaseServerClient } from "@/lib/supabase/server"

import { loadClientTerms, suggestedRows, type ServiceRow } from "./terms"

export type RolePage = { id: string; url: string; path: string; title: string | null; type: SitePageType | null; manual: boolean }

export type RoleContext = {
  /** url_key → the page's type, to tell what kind of page Google ranks. */
  pageTypes: Record<string, SitePageType>
  /** page id → its type and whether a person set it (Rankings → On the site). */
  byId: Record<string, { type: SitePageType; manual: boolean }>
}

/** Page types of the client's site, keyed by address (Rankings → Keywords). */
export const getRoleContext = cache(async (clientId: string): Promise<RoleContext> => {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("site_pages")
    .select("id, url_key, page_type, page_type_source")
    .eq("client_id", clientId)
    .is("gone_at", null)
    .not("page_type", "is", null)
    .limit(5000)
  const pageTypes: Record<string, SitePageType> = {}
  const byId: RoleContext["byId"] = {}
  for (const p of data ?? []) {
    if (!p.page_type) continue
    pageTypes[p.url_key] = p.page_type
    byId[p.id] = { type: p.page_type, manual: p.page_type_source === "manual" }
  }
  return { pageTypes, byId }
})

export type ServicesCard = {
  rows: ServiceRow[]
  /** What the profile and locations suggest, to add back what was removed. */
  suggested: ServiceRow[]
  saved: boolean
  /** The client's pages to point a service or city at (service and city pages first). */
  pages: RolePage[]
}

export async function getServicesCard(clientId: string): Promise<ServicesCard> {
  const supabase = await createSupabaseServerClient()
  const [loaded, { data: pages }] = await Promise.all([
    loadClientTerms(supabase as unknown as Db, clientId),
    supabase
      .from("site_pages")
      .select("id, url, path, seo_title, page_type, page_type_source")
      .eq("client_id", clientId)
      .is("gone_at", null)
      .is("hidden_at", null)
      .limit(2000),
  ])
  const rank = (t: SitePageType | null) => (t === "service" ? 0 : t === "city" ? 1 : t === "home" ? 2 : 3)
  return {
    rows: loaded.rows,
    suggested: suggestedRows(loaded.sources),
    saved: loaded.saved,
    pages: (pages ?? [])
      .filter((p) => !["article", "legal", "other"].includes(p.page_type ?? ""))
      .map((p) => ({ id: p.id, url: p.url, path: p.path, title: p.seo_title, type: p.page_type, manual: p.page_type_source === "manual" }))
      .sort((a, b) => rank(a.type) - rank(b.type) || a.path.localeCompare(b.path)),
  }
}


export type ArticleGap = { id: string; phrase: string; page: string | null }

/**
 * Article keywords with no article written or planned yet (Content → Plan). An article that
 * mentions the keyword without being aimed at it doesn't count: the keyword needs its own.
 */
export async function getArticleGaps(clientId: string): Promise<ArticleGap[]> {
  const supabase = await createSupabaseServerClient()
  const [{ data: keywords }, { data: articles }, { data: ideas }] = await Promise.all([
    supabase
      .from("keywords")
      .select("id, phrase, role_page")
      .eq("client_id", clientId)
      .eq("role", "article")
      .eq("tracked", true)
      .is("archived_at", null)
      .order("phrase")
      .limit(200),
    supabase.from("content_articles").select("keyword_id").eq("client_id", clientId).is("removed_at", null).not("keyword_id", "is", null).limit(2000),
    supabase.from("content_ideas").select("keyword_id").eq("client_id", clientId).not("keyword_id", "is", null).limit(2000),
  ])
  const covered = new Set([...(articles ?? []), ...(ideas ?? [])].map((r) => r.keyword_id))
  return (keywords ?? []).filter((k) => !covered.has(k.id)).map((k) => ({ id: k.id, phrase: k.phrase, page: k.role_page }))
}

export type RoleSummary = { page: number; article: number; mixed: number; offTopic: number; articleGaps: number }

/** Client Overview: how the tracked keywords split between site pages and articles. */
export async function getRoleSummary(clientId: string): Promise<RoleSummary | null> {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from("keywords")
    .select("role")
    .eq("client_id", clientId)
    .eq("tracked", true)
    .is("archived_at", null)
    .not("role", "is", null)
    .limit(2000)
  if (!data?.length) return null
  const n = (g: string) => data.filter((k) => k.role && ROLE_GROUP[k.role] === g).length
  const gaps = n("article") ? (await getArticleGaps(clientId)).length : 0
  return { page: n("page"), article: n("article"), mixed: n("mixed"), offTopic: n("off_topic"), articleGaps: gaps }
}
