"use server"

import { refresh } from "next/cache"

import { PAGE_TYPE_LABEL } from "@/features/keyword-roles/constants"
import { PermissionError, requirePermission } from "@/lib/auth"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { Db } from "@/lib/dataforseo/client"
import { loadSite } from "./scan"
import { placementSoon } from "./soon"
import type { KeywordPlaces, SitePageDetail } from "./types"
import { bareHost, cleanUrl, urlKey } from "./urls"

type Result<T = void> = { ok: true; data?: T } | { ok: false; error: string }

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)

async function guard(): Promise<string | null> {
  try {
    await requirePermission("rankings.manage")
    return null
  } catch (error) {
    if (error instanceof PermissionError) return error.message
    throw error
  }
}

/** The database writes its refusals (P0001, 42501) for people; anything else gets the fallback. */
const say = (e: { code?: string; message: string }, fallback: string) => (e.code === "P0001" || e.code === "42501" ? e.message : fallback)

export async function loadKeywordPlaces(keywordId: string): Promise<Result<KeywordPlaces>> {
  if (!isUuid(keywordId)) return { ok: false, error: "Unknown keyword." }
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("keyword_places", { p_keyword_id: keywordId })
  if (error) return { ok: false, error: say(error, "Couldn't load where it appears. Try again.") }
  return { ok: true, data: data as unknown as KeywordPlaces }
}

export async function loadSitePage(pageId: string): Promise<Result<SitePageDetail>> {
  if (!isUuid(pageId)) return { ok: false, error: "Unknown page." }
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("site_page_detail", { p_page_id: pageId })
  if (error) return { ok: false, error: say(error, "Couldn't load the page. Try again.") }
  return { ok: true, data: data as unknown as SitePageDetail }
}

export type TargetChoice = {
  kind: "page" | "article"
  id: string
  title: string
  detail: string
  /** Fits the keyword's role (docs/plans/keyword-roles): shown first. */
  fits?: boolean
}

/** Which page types a keyword of each role belongs on. */
const FITS: Record<string, string[]> = {
  home: ["home"],
  service: ["service"],
  city: ["city"],
  contact: ["contact", "about"],
  faq: ["service", "faq"],
  article: ["article"],
  mixed: ["service", "article"],
  off_topic: [],
}

/**
 * Pages and unpublished articles a keyword can be meant for. With `keywordId`, the ones that fit
 * its role come first (the service's own page before other service pages).
 */
export async function loadTargetChoices(clientId: string, keywordId?: string): Promise<Result<TargetChoice[]>> {
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const db = await createSupabaseServerClient()
  const [pages, articles, keyword, services] = await Promise.all([
    db.from("site_pages").select("id, path, seo_title, h1, state, page_type").eq("client_id", clientId).is("gone_at", null).is("hidden_at", null).neq("state", "moved").order("priority").order("path").limit(1000),
    db.from("content_articles").select("id, title, status").eq("client_id", clientId).neq("status", "published").is("removed_at", null).order("updated_at", { ascending: false }).limit(100),
    isUuid(keywordId) ? db.from("keywords").select("role, role_page").eq("id", keywordId).eq("client_id", clientId).maybeSingle() : Promise.resolve({ data: null }),
    isUuid(keywordId) ? db.from("client_services").select("name, page_id").eq("client_id", clientId).not("page_id", "is", null) : Promise.resolve({ data: [] }),
  ])
  if (pages.error || articles.error) return { ok: false, error: "Couldn't load the pages. Try again." }
  const role = keyword.data?.role ?? null
  const fits = role ? FITS[role] ?? [] : []
  const own = keyword.data?.role_page
    ? (services.data ?? []).find((s) => s.name.toLowerCase() === keyword.data!.role_page!.toLowerCase())?.page_id ?? null
    : null
  const choices: TargetChoice[] = [
    ...(pages.data ?? []).map(
      (p): TargetChoice => ({
        kind: "page",
        id: p.id,
        title: p.seo_title ?? p.h1 ?? p.path,
        detail: p.page_type ? `${p.path} · ${PAGE_TYPE_LABEL[p.page_type]}` : p.path,
        fits: p.id === own || (p.page_type !== null && fits.includes(p.page_type)),
      }),
    ),
    ...(articles.data ?? []).map(
      (a): TargetChoice => ({ kind: "article", id: a.id, title: a.title || "Untitled", detail: "Article, not published yet", fits: fits.includes("article") }),
    ),
  ]
  // The service's own page first, then the others that fit, in their order.
  return { ok: true, data: [...choices.filter((c) => c.id === own), ...choices.filter((c) => c.id !== own)] }
}

export type TargetInput = { pageId: string } | { articleId: string } | { url: string } | null

/** Sets the page a keyword is meant for; null clears it. */
export async function setKeywordTarget(keywordId: string, target: TargetInput): Promise<Result> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(keywordId)) return { ok: false, error: "Unknown keyword." }

  let args: { p_page_id?: string; p_article_id?: string; p_url?: string; p_url_key?: string } = {}
  if (target && "pageId" in target) {
    if (!isUuid(target.pageId)) return { ok: false, error: "Unknown page." }
    args = { p_page_id: target.pageId }
  } else if (target && "articleId" in target) {
    if (!isUuid(target.articleId)) return { ok: false, error: "Unknown article." }
    args = { p_article_id: target.articleId }
  } else if (target) {
    const typed = target.url.trim()
    const url = cleanUrl(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`)
    if (!url || !url.hostname.includes(".")) return { ok: false, error: "Type a full web address, like https://example.com/car-insurance" }
    args = { p_url: url.href, p_url_key: urlKey(url) }
  }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("set_keyword_target", { p_keyword_id: keywordId, ...args })
  if (error) return { ok: false, error: say(error, "Couldn't save the target page. Try again.") }
  refresh()
  return { ok: true }
}

export async function scanSite(clientId: string): Promise<Result> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("request_site_scan", { p_client_id: clientId })
  if (error) return { ok: false, error: say(error, "Couldn't start the scan. Try again.") }
  placementSoon(clientId, { read: true })
  refresh()
  return { ok: true }
}

export async function addSitePage(clientId: string, typed: string): Promise<Result> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  const raw = typed.trim()
  const url = cleanUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  if (!url || !url.hostname.includes(".")) return { ok: false, error: "Type a full web address, like https://example.com/car-insurance" }
  const db = await createSupabaseServerClient()
  const site = await loadSite(db as unknown as Db, clientId)
  if (!site.hosts.has(bareHost(url.hostname))) return { ok: false, error: "That page is on another website." }
  const { error } = await db.rpc("add_site_page", { p_client_id: clientId, p_url: url.href, p_url_key: urlKey(url), p_path: url.pathname })
  if (error) return { ok: false, error: say(error, "Couldn't add the page. Try again.") }
  placementSoon(clientId, { read: true })
  refresh()
  return { ok: true }
}

export async function hideSitePage(pageId: string, hidden: boolean): Promise<Result> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(pageId)) return { ok: false, error: "Unknown page." }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("hide_site_page", { p_page_id: pageId, p_hidden: hidden })
  if (error) return { ok: false, error: say(error, "Couldn't change the page. Try again.") }
  refresh()
  return { ok: true }
}

export type ScanSettingsInput = { enabled: boolean; pageLimit: number; skipPatterns: string[]; extraSitemaps: string[] }

export async function saveSiteScanSettings(clientId: string, v: ScanSettingsInput): Promise<Result> {
  const denied = await guard()
  if (denied) return { ok: false, error: denied }
  if (!isUuid(clientId)) return { ok: false, error: "Unknown client." }
  if (!Number.isInteger(v.pageLimit) || v.pageLimit < 10 || v.pageLimit > 2000) return { ok: false, error: "The page limit is 10 to 2,000." }
  if (v.skipPatterns.length > 50) return { ok: false, error: "50 patterns at most." }
  const sitemaps = v.extraSitemaps.map((s) => s.trim()).filter(Boolean)
  if (sitemaps.length > 10) return { ok: false, error: "10 sitemaps at most." }
  if (sitemaps.some((s) => !cleanUrl(s))) return { ok: false, error: "A sitemap is a full web address, like https://example.com/sitemap.xml" }
  const db = await createSupabaseServerClient()
  const { error } = await db.rpc("save_site_scan_settings", {
    p_client_id: clientId,
    p: { enabled: v.enabled, page_limit: v.pageLimit, skip_patterns: v.skipPatterns, extra_sitemaps: sitemaps },
  })
  if (error) return { ok: false, error: say(error, "Couldn't save the settings. Try again.") }
  refresh()
  return { ok: true }
}
