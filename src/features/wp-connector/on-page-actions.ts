"use server"

import type { ActionResult } from "@/features/tasks/schemas"
import { PermissionError, requirePermission } from "@/lib/auth"
import { toCsv } from "@/lib/csv"
import type { Db } from "@/lib/dataforseo/client"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { suggestSeo, SUGGEST_MAX_PAGES, type PageSuggestions } from "./ai"
import { ISSUE_INFO, type IssueCode } from "./issues"
import { callConnection } from "./server"
import {
  getOnPageChanges,
  getOnPageRowsForCsv,
  type OnPageChange,
  type OnPageFilter,
} from "./on-page"

/**
 * The On-page SEO page's actions (docs/plans/wp-connector/06-on-page-seo-ui.md). Saving and
 * Undo are updateWpPageSeo and undoWpChange in actions.ts.
 */

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)

/** The connection, when the signed-in person can see it (RLS) and it isn't removed. */
async function visibleConnection(id: string) {
  if (!isUuid(id)) return null
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("wp_connections")
    .select("id, client_id, status")
    .eq("id", id)
    .maybeSingle()
  return data && data.status !== "removed" ? data : null
}

/** "Suggest with AI": three title and description options for each page (at most 20). */
export async function suggestWpSeo(
  connectionId: string,
  wpIds: number[],
): Promise<ActionResult<{ pages: PageSuggestions[] }>> {
  try {
    await requirePermission("website.edit")
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message }
    throw e
  }
  const ids = (Array.isArray(wpIds) ? wpIds : []).filter((n) => Number.isInteger(n) && n > 0)
  if (!ids.length) return { ok: false, error: "Choose at least one page." }
  if (ids.length > SUGGEST_MAX_PAGES)
    return { ok: false, error: `Choose at most ${SUGGEST_MAX_PAGES} pages at a time.` }
  const conn = await visibleConnection(connectionId)
  if (!conn) return { ok: false, error: "Unknown site." }
  if (!hasSupabaseSecretKey()) return { ok: false, error: "The server isn't set up for this yet." }
  const r = await suggestSeo(createSupabaseAdminClient() as unknown as Db, {
    clientId: conn.client_id,
    connectionId: conn.id,
    wpIds: ids,
  })
  return r.ok ? { ok: true, data: { pages: r.pages } } : { ok: false, error: r.error }
}

/** The changes of one page, for its edit sheet. */
export async function getWpPageHistory(
  connectionId: string,
  wpId: number,
): Promise<ActionResult<{ changes: OnPageChange[] }>> {
  if (!Number.isInteger(wpId) || wpId <= 0) return { ok: false, error: "Unknown page." }
  if (!(await visibleConnection(connectionId))) return { ok: false, error: "Unknown site." }
  return { ok: true, data: { changes: await getOnPageChanges(connectionId, { wpId, limit: 30 }) } }
}

const ISSUES = Object.keys(ISSUE_INFO) as (IssueCode | "site_discouraged")[]

/** The pages matching the filter as a CSV (what the table shows, without paging). */
export async function exportWpPagesCsv(
  connectionId: string,
  filter: Omit<OnPageFilter, "page" | "sort">,
): Promise<ActionResult<{ csv: string; count: number }>> {
  if (!(await visibleConnection(connectionId))) return { ok: false, error: "Unknown site." }
  const clean: Omit<OnPageFilter, "page" | "sort"> = {
    issue:
      filter.issue === "any" || ISSUES.includes(filter.issue as IssueCode) ? filter.issue : null,
    type: filter.type === "page" || filter.type === "post" ? filter.type : null,
    q: typeof filter.q === "string" ? filter.q.slice(0, 80) || null : null,
  }
  const rows = await getOnPageRowsForCsv(connectionId, clean)
  const csv = toCsv(
    [
      "Page",
      "Type",
      "Status",
      "Address",
      "SEO title",
      "SEO title length",
      "Meta description",
      "Meta description length",
      "Focus keyword",
      "Canonical",
      "Noindex",
      "Words",
      "Issues",
      "Last changed",
    ],
    rows.map((r) => [
      r.title,
      r.type,
      r.status,
      r.url,
      r.seoTitle,
      r.seoTitle ? [...r.seoTitle].length : null,
      r.seoDescription,
      r.seoDescription ? [...r.seoDescription].length : null,
      r.focusKeyword,
      r.canonical,
      r.noindex,
      r.wordCount,
      r.issues.map((i) => ISSUE_INFO[i]?.label ?? i).join("; "),
      r.modifiedAt?.slice(0, 10) ?? null,
    ]),
  )
  return { ok: true, data: { csv, count: rows.length } }
}

export type WpCategory = { id: number; name: string; parent: number; count: number }

/** terms.list answers, kept an hour per site (categories rarely change). */
const categoryCache = new Map<
  string,
  { at: number; data: { categories: WpCategory[]; defaultId: number | null } }
>()

/** The site's categories, for the article editor and Content settings. */
export async function listWpCategories(
  connectionId: string,
  opts: { fresh?: boolean } = {},
): Promise<ActionResult<{ categories: WpCategory[]; defaultId: number | null }>> {
  try {
    await requirePermission("content.write")
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: e.message }
    throw e
  }
  if (!(await visibleConnection(connectionId))) return { ok: false, error: "Unknown site." }
  const cached = categoryCache.get(connectionId)
  if (cached && !opts.fresh && Date.now() - cached.at < 3600_000)
    return { ok: true, data: cached.data }
  if (!hasSupabaseSecretKey()) return { ok: false, error: "The server isn't set up for this yet." }
  const r = await callConnection<{ terms?: unknown[]; default?: unknown }>(
    createSupabaseAdminClient() as unknown as Db,
    connectionId,
    "terms.list",
    { taxonomy: "category" },
    { read: true, timeoutMs: 20_000 },
  )
  if (!r.ok) return { ok: false, error: r.message }
  const categories: WpCategory[] = []
  for (const t of Array.isArray(r.data.terms) ? r.data.terms.slice(0, 500) : []) {
    const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>
    const id = Number(o.id)
    if (!Number.isInteger(id) || id <= 0 || typeof o.name !== "string") continue
    categories.push({
      id,
      name: o.name.slice(0, 200),
      parent: Number.isInteger(Number(o.parent)) ? Number(o.parent) : 0,
      count: Number.isInteger(Number(o.count)) ? Number(o.count) : 0,
    })
  }
  const defaultId =
    Number.isInteger(Number(r.data.default)) && Number(r.data.default) > 0
      ? Number(r.data.default)
      : null
  const data = { categories, defaultId }
  categoryCache.set(connectionId, { at: Date.now(), data })
  return { ok: true, data }
}
