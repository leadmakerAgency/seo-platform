import "server-only"

import type { Db } from "@/lib/dataforseo/client"
import type { Json } from "@/lib/supabase/database.types"
import type { SiteSnapshot } from "./inventory"
import type { SeoFields } from "./seo-fields"
import { callConnection } from "./server"
import { recomputeIssues } from "./sync"

/**
 * Sends one SEO change (a wp_changes row the team started) to the site and records the answer
 * (docs/plans/wp-connector/05-seo-adapters.md). Runs with the service client after the caller's
 * permission and the change were checked by start_wp_seo_change / start_wp_seo_revert.
 */

export type SeoValues = {
  title: string | null
  description: string | null
  focus_keyword: string | null
  canonical: string | null
  noindex: boolean
}

export type SeoChangeOutcome =
  | { status: "applied"; changeId: string; changed: string[]; purged: string[] }
  | {
      status: "conflict"
      changeId: string
      message: string
      fields: string[]
      current: SeoValues | null
    }
  | { status: "failed"; changeId: string; message: string }

/** What the actions return: a failure is an error instead. */
export type SeoChangeDone = Exclude<SeoChangeOutcome, { status: "failed" }>

type UpdateData = {
  changed?: unknown
  before?: unknown
  after?: unknown
  purged?: unknown
}

const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 20) : []

const objectOrNull = (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null

function seoValues(v: Record<string, unknown> | null): SeoValues | null {
  if (!v) return null
  const text = (x: unknown) => (typeof x === "string" && x !== "" ? x : null)
  return {
    title: text(v.title),
    description: text(v.description),
    focus_keyword: text(v.focus_keyword),
    canonical: text(v.canonical),
    noindex: v.noindex === true,
  }
}

// finish_wp_change takes SQL nulls for "nothing to record"; the generated types say Json.
const sqlNull = null as unknown as Json

export const CONFLICT_MESSAGE =
  "Someone changed this page's SEO in WordPress since the last sync. Check the current values, then save again."

export async function sendSeoChange(
  admin: Db,
  change: {
    id: string
    connectionId: string
    wpId: number
    fields: SeoFields
    expect: Record<string, unknown> | null
  },
): Promise<SeoChangeOutcome> {
  const args: Record<string, unknown> = { id: change.wpId, fields: change.fields }
  if (change.expect) args.expect = change.expect
  // Not retried: a change that timed out may still have landed (the next sync shows it).
  const r = await callConnection<UpdateData>(admin, change.connectionId, "seo.update", args, {
    timeoutMs: 30_000,
  })

  const finish = (
    status: "applied" | "failed" | "conflict",
    before: Json,
    after: Json,
    error: string,
  ) =>
    admin.rpc("finish_wp_change", {
      p_id: change.id,
      p_status: status,
      p_before: before,
      p_after: after,
      p_error: error,
    })

  const detected = (r.row?.detected ?? {}) as { site?: SiteSnapshot }
  const supportsFocus = detected.site?.seo_plugin.supports_focus ?? false
  const refreshIssues = () =>
    recomputeIssues(admin, change.connectionId, supportsFocus).catch((error) => {
      console.error("[wp-connector] issues after an SEO change failed", error)
      return 0
    })

  if (r.ok) {
    const data = (r.data ?? {}) as UpdateData
    const before = objectOrNull(data.before)
    const after = objectOrNull(data.after)
    const { error } = await finish(
      "applied",
      (before ?? sqlNull) as Json,
      (after ?? sqlNull) as Json,
      "",
    )
    if (error) console.error("[wp-connector] couldn't record an applied change", error.message)
    await refreshIssues()
    return {
      status: "applied",
      changeId: change.id,
      changed: strings(data.changed),
      purged: strings(data.purged),
    }
  }

  if (r.code === "conflict") {
    const current = objectOrNull(r.details?.current)
    await finish("conflict", sqlNull, (current ?? sqlNull) as Json, CONFLICT_MESSAGE)
    if (current) await refreshIssues()
    return {
      status: "conflict",
      changeId: change.id,
      message: CONFLICT_MESSAGE,
      fields: strings(r.details?.fields),
      current: seoValues(current),
    }
  }

  await finish("failed", sqlNull, sqlNull, r.message)
  return { status: "failed", changeId: change.id, message: r.message }
}
