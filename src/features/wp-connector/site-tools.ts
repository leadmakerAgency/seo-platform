import "server-only"

import type { Db } from "@/lib/dataforseo/client"
import type { Json } from "@/lib/supabase/database.types"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import type { CallErrorCode } from "@/lib/wp-connector/client"
import { allowLocalSites, isCallableSiteUrl } from "@/lib/wp-connector/site"
import {
  buildLocalBusiness,
  findBusinessSchema,
  guessBusinessType,
  isBusinessType,
  type BuiltSchema,
  type BusinessProfile,
} from "./schema-build"
import { callConnection } from "./server"

/**
 * The On-page SEO page's Redirects and Schema tabs (docs/plans/wp-connector/08-redirects-schema.md):
 * what they show, and sending a change (a wp_changes row of kind redirect / schema) to the site.
 * The page checked that the person can see the site; reading the site needs its secret, so the
 * calls use the service client.
 */

export type WpRedirect = {
  id: number
  source: string
  target: string
  code: number
  hits: number
  lastHit: string | null
  createdAt: string | null
}

export type SiteChange = {
  id: string
  action: string
  fields: Record<string, unknown>
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  actor: string | null
  createdAt: string
  isUndo: boolean
  undone: boolean
}

export type DeletedPage = { title: string; url: string; path: string; deletedAt: string }

export type RedirectsView =
  | {
      ok: true
      backend: "redirection" | "lmc"
      max: number
      redirects: WpRedirect[]
      suggestions: DeletedPage[]
      changes: SiteChange[]
    }
  | { ok: false; error: string }

const obj = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null

const NO_SERVICE = "The server is missing SUPABASE_SECRET_KEY, so it can't read the site."

function cleanRedirect(v: unknown): WpRedirect | null {
  const o = obj(v)
  if (!o || !Number.isInteger(o.id) || typeof o.source !== "string") return null
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : null)
  return {
    id: o.id as number,
    source: o.source.slice(0, 300),
    target: str(o.target, 2000) ?? "",
    code: Number.isInteger(o.code) ? (o.code as number) : 301,
    hits: Number.isInteger(o.hits) ? (o.hits as number) : 0,
    lastHit: str(o.last_hit, 40),
    createdAt: str(o.created_at, 40),
  }
}

/** The path of a page address relative to the site ("/old-page"). */
export function sitePath(url: string, homeUrl: string): string | null {
  try {
    const u = new URL(url)
    const home = new URL(homeUrl)
    if (u.host.toLowerCase() !== home.host.toLowerCase()) return null
    const base = home.pathname.replace(/\/+$/, "")
    let path = decodeURIComponent(u.pathname)
    if (base) {
      if (!`${path}/`.toLowerCase().startsWith(`${base}/`.toLowerCase())) return null
      path = path.slice(base.length) || "/"
    }
    return path.replace(/\/+$/, "") || "/"
  } catch {
    return null
  }
}

/** Recent redirect or schema changes, newest first. */
export async function getSiteChanges(
  connectionId: string,
  kind: "redirect" | "schema",
  limit = 20,
): Promise<SiteChange[]> {
  const db = await createSupabaseServerClient()
  const { data } = await db
    .from("wp_changes")
    .select(
      "id, fields, before, after, status, created_at, reverts_change_id, reverted_by_change_id, actor:team_members!wp_changes_actor_id_fkey(full_name, email)",
    )
    .eq("connection_id", connectionId)
    .eq("kind", kind)
    .eq("status", "applied")
    .order("created_at", { ascending: false })
    .limit(limit)
  return (data ?? []).map((r) => {
    const actor = r.actor as { full_name: string | null; email: string } | null
    const fields = obj(r.fields) ?? {}
    return {
      id: r.id,
      action: typeof fields.action === "string" ? fields.action : "",
      fields,
      before: obj(r.before),
      after: obj(r.after),
      actor: actor ? actor.full_name || actor.email.split("@")[0] : null,
      createdAt: r.created_at,
      isUndo: r.reverts_change_id !== null,
      undone: r.reverted_by_change_id !== null,
    }
  })
}

export async function getRedirectsView(connectionId: string, homeUrl: string): Promise<RedirectsView> {
  if (!hasSupabaseSecretKey()) return { ok: false, error: NO_SERVICE }
  const db = await createSupabaseServerClient()
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString()
  const [r, deleted, changes] = await Promise.all([
    callConnection<{ backend?: unknown; redirects?: unknown[]; max?: unknown }>(
      createSupabaseAdminClient() as unknown as Db,
      connectionId,
      "redirects.list",
      {},
      { read: true, timeoutMs: 20_000 },
    ),
    db
      .from("wp_pages")
      .select("title, url, deleted_at")
      .eq("connection_id", connectionId)
      .not("deleted_at", "is", null)
      .gte("deleted_at", since)
      .in("type", ["page", "post"])
      .not("url", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(50),
    getSiteChanges(connectionId, "redirect"),
  ])
  if (!r.ok) {
    return {
      ok: false,
      error:
        r.code === "unknown_op"
          ? "The site has an older LeadMaker Connector without redirects. Update the plugin on the site."
          : r.message,
    }
  }
  const redirects = (Array.isArray(r.data.redirects) ? r.data.redirects : [])
    .map(cleanRedirect)
    .filter((x): x is WpRedirect => x !== null)
  const taken = new Set(redirects.map((x) => x.source.toLowerCase().replace(/\/+$/, "")))
  const suggestions: DeletedPage[] = []
  for (const p of deleted.data ?? []) {
    const path = p.url ? sitePath(p.url, homeUrl) : null
    if (!path || path === "/" || taken.has(path.toLowerCase())) continue
    taken.add(path.toLowerCase())
    suggestions.push({ title: p.title, url: p.url!, path, deletedAt: p.deleted_at! })
    if (suggestions.length >= 10) break
  }
  return {
    ok: true,
    backend: r.data.backend === "redirection" ? "redirection" : "lmc",
    max: Number.isInteger(r.data.max) ? (r.data.max as number) : 1000,
    redirects,
    suggestions,
    changes,
  }
}

// ---------------------------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------------------------

export type SchemaView = {
  built: BuiltSchema
  type: string
  where: "front" | "all"
  /** What the site holds now (null when it couldn't be read). */
  onSite: {
    schema: Record<string, unknown> | null
    where: "front" | "all" | null
    updatedAt: string | null
    printing: boolean
  } | null
  siteError: string | null
  /** Business schema another plugin prints on the home page. */
  other: { types: string[]; provider: string | null } | null
  changes: SiteChange[]
}

const PROFILE_COLUMNS =
  "business_name, legal_name, phone, public_email, street, city, region, postal_code, country_code, service_area_business, service_areas, primary_category, services, hours, year_founded, description"

/** The business profile, the client's social profiles, and the JSON-LD built from them. */
export async function buildClientSchema(
  db: Db,
  client: { id: string; name: string },
  homeUrl: string,
  type: string | null,
): Promise<{ built: BuiltSchema; type: string }> {
  const [{ data: profile }, { data: socials }] = await Promise.all([
    db.from("client_business_profiles").select(PROFILE_COLUMNS).eq("client_id", client.id).maybeSingle(),
    db
      .from("social_accounts")
      .select("profile_url")
      .eq("client_id", client.id)
      .eq("status", "connected")
      .not("profile_url", "is", null)
      .limit(20),
  ])
  const p = profile as BusinessProfile | null
  const chosen = isBusinessType(type) ? type : guessBusinessType(p?.primary_category)
  const built = buildLocalBusiness(p, {
    type: chosen,
    homeUrl,
    clientName: client.name,
    sameAs: (socials ?? []).map((s) => s.profile_url).filter((u): u is string => !!u),
  })
  return { built, type: chosen }
}

/** The home page's HTML (at most 2 MB), following up to 3 redirects on public addresses. */
async function fetchHomeHtml(homeUrl: string): Promise<string | null> {
  let url = homeUrl.replace(/\/*$/, "/")
  for (let hop = 0; hop < 4; hop++) {
    if (!isCallableSiteUrl(url, allowLocalSites())) return null
    let res: Response
    try {
      res = await fetch(url, {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        headers: { "user-agent": "LeadMaker-Shockwave/1.0", accept: "text/html" },
      })
    } catch {
      return null
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location")
      if (!next) return null
      url = new URL(next, url).toString()
      continue
    }
    if (!res.ok || !res.body) return null
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    while (size < 2_000_000) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.length
    }
    await reader.cancel().catch(() => {})
    return new TextDecoder().decode(Buffer.concat(chunks))
  }
  return null
}

export async function getSchemaView(
  client: { id: string; name: string },
  connectionId: string,
  homeUrl: string,
): Promise<SchemaView> {
  const db = (await createSupabaseServerClient()) as unknown as Db
  const changes = await getSiteChanges(connectionId, "schema", 10)
  const lastSet = changes.find((c) => c.action === "set")
  const lastType = typeof lastSet?.fields.type === "string" ? lastSet.fields.type : null
  const [{ built, type }, site, html] = await Promise.all([
    buildClientSchema(db, client, homeUrl, lastType),
    hasSupabaseSecretKey()
      ? callConnection<{ schema?: unknown; where?: unknown; updated_at?: unknown; printing?: unknown }>(
          createSupabaseAdminClient() as unknown as Db,
          connectionId,
          "schema.get",
          {},
          { read: true, timeoutMs: 20_000 },
        )
      : Promise.resolve(null),
    fetchHomeHtml(homeUrl),
  ])
  const onSite =
    site?.ok === true
      ? {
          schema: obj(site.data.schema),
          where:
            site.data.where === "all" ? ("all" as const) : site.data.where === "front" ? ("front" as const) : null,
          updatedAt: typeof site.data.updated_at === "string" ? site.data.updated_at : null,
          printing: site.data.printing === true,
        }
      : null
  const found = html ? findBusinessSchema(html) : null
  return {
    built,
    type,
    where: onSite?.where ?? (lastSet?.fields.where === "all" ? "all" : "front"),
    onSite,
    siteError: !site
      ? NO_SERVICE
      : site.ok
        ? null
        : site.code === "unknown_op"
          ? "The site has an older LeadMaker Connector without schema. Update the plugin on the site."
          : site.message,
    other: found && found.types.length ? found : null,
    changes,
  }
}

// ---------------------------------------------------------------------------------------------
// Sending a change
// ---------------------------------------------------------------------------------------------

const sqlNull = null as unknown as Json

export type SiteChangeResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: CallErrorCode; message: string; details?: Record<string, unknown> }

/**
 * Sends one started change and records the answer. `record` picks what to store as before /
 * after from the site's answer.
 */
export async function sendSiteChange<T>(
  admin: Db,
  change: { id: string; connectionId: string },
  op: string,
  args: Record<string, unknown>,
  record: (data: T) => { before: Record<string, unknown> | null; after: Record<string, unknown> | null },
): Promise<SiteChangeResult<T>> {
  // Not retried: a change that timed out may still have landed.
  const r = await callConnection<T>(admin, change.connectionId, op, args, { timeoutMs: 30_000 })
  if (r.ok) {
    const { before, after } = record(r.data)
    const { error } = await admin.rpc("finish_wp_change", {
      p_id: change.id,
      p_status: "applied",
      p_before: (before ?? sqlNull) as Json,
      p_after: (after ?? sqlNull) as Json,
      p_error: "",
    })
    if (error) console.error("[wp-connector] couldn't record an applied change", error.message)
    return { ok: true, data: r.data }
  }
  await admin.rpc("finish_wp_change", {
    p_id: change.id,
    p_status: "failed",
    p_before: sqlNull,
    p_after: sqlNull,
    p_error: r.message,
  })
  return { ok: false, code: r.code, message: r.message, details: r.details }
}
