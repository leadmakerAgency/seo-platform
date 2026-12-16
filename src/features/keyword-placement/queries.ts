import "server-only"

import { cache } from "react"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { Placement, PlacementSummary, SiteScan } from "./types"

/** Reads for the keyword placement screens. The functions check that the viewer can see the client. */

const EMPTY: Placement = { pages: 0, read: 0, keywords: [] }

/** Where every tracked keyword is. Never breaks the page it sits on: an error shows as "not read". */
export const getPlacement = cache(async (clientId: string): Promise<Placement> => {
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("keyword_placement", { p_client_id: clientId })
  if (error) console.error("[keyword-placement] could not load", error.message)
  return (data as Placement | null) ?? EMPTY
})

export async function getSiteScan(clientId: string): Promise<SiteScan> {
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("site_pages_list", { p_client_id: clientId })
  if (error) throw new Error(`Could not load the site's pages: ${error.message}`)
  return data as unknown as SiteScan
}

export async function getPlacementSummary(clientId: string): Promise<PlacementSummary | null> {
  const db = await createSupabaseServerClient()
  const { data, error } = await db.rpc("keyword_placement_summary", { p_client_id: clientId })
  if (error) return null
  return data as unknown as PlacementSummary
}

/** How many tracked keywords each article has (for the article list and the plan board). */
export async function getArticleKeywordCounts(clientId: string): Promise<Record<string, number>> {
  const db = await createSupabaseServerClient()
  const out: Record<string, number> = {}
  for (let from = 0; from < 20_000; from += 1000) {
    const { data } = await db
      .from("keyword_article_hits")
      .select("article_id, keyword_id, keywords!inner(archived_at)")
      .eq("client_id", clientId)
      .is("keywords.archived_at", null)
      .order("article_id")
      .order("keyword_id")
      .range(from, from + 999)
    for (const r of data ?? []) out[r.article_id] = (out[r.article_id] ?? 0) + 1
    if ((data?.length ?? 0) < 1000) break
  }
  return out
}

/** The tracked keywords found on each page of a WordPress Connector site, strongest first. */
export async function getKeywordsByWpPage(clientId: string, connectionId: string): Promise<Record<number, string[]>> {
  const db = await createSupabaseServerClient()
  const out: Record<number, string[]> = {}
  for (let from = 0; from < 20_000; from += 1000) {
    const { data } = await db
      .from("keyword_page_hits")
      .select("exact, keywords!inner(phrase, archived_at), site_pages!inner(wp_id, wp_connection_id)")
      .eq("client_id", clientId)
      .eq("site_pages.wp_connection_id", connectionId)
      .is("keywords.archived_at", null)
      .order("exact", { ascending: false })
      .order("page_id")
      .order("keyword_id")
      .range(from, from + 999)
    for (const r of data ?? []) if (r.site_pages.wp_id !== null) (out[r.site_pages.wp_id] ??= []).push(r.keywords.phrase)
    if ((data?.length ?? 0) < 1000) break
  }
  return out
}
