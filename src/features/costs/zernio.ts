import "server-only"

import { z } from "zod"

import type { Db } from "@/lib/dataforseo/client"
import { hasZernioApiKey } from "@/lib/env.server"
import { request, ZernioError } from "@/lib/zernio/client"
import type { Json } from "@/lib/supabase/database.types"

/**
 * Zernio's bill, per client (docs/plans/pricing/00-plan.md, section 5). Read once a day from the
 * hourly zernio-sync job, or on demand from the Costs page. Only billing read-outs are called:
 * they're included in Zernio's price and never spend money.
 *
 * - GET /v1/usage (no metering params): the team snapshot. Amounts in cents: spend.currentPeriodCents,
 *   creditsRemainingCents, xSpendCents, xSpendLimitCents; usage.connectedAccounts.
 * - GET /v1/usage?range=custom&from&to&granularity=total&groupBy=profile: spend in US dollars with
 *   attribution.groups (each carries profileId and externalId, our client id) and
 *   attribution.unattributed. Zernio bills UTC days, so months here are UTC calendar months.
 *
 * Zernio's docs don't give every field of a group, so parsing is forgiving: a group's byProduct
 * (USD per product) is used when present, else its totalUsd.
 */

const loose = z.record(z.string(), z.unknown())

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value)
  return null
}

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

export type ZernioCostRow = { client: string | null; product: string; usd: number }

/** USD per product from a slice ({ byProduct, totalUsd } or a bare number). Skips totals. */
function slice(value: unknown): { product: string; usd: number }[] {
  const n = num(value)
  if (n !== null) return n ? [{ product: "all", usd: n }] : []
  const o = obj(value)
  if (!o) return []
  const byProduct = obj(o.byProduct) ?? obj(o.by_product) ?? obj(o.products)
  if (byProduct) {
    const out: { product: string; usd: number }[] = []
    for (const [product, v] of Object.entries(byProduct)) {
      const usd = num(v) ?? num(obj(v)?.amount) ?? num(obj(v)?.usd)
      if (usd && product !== "total") out.push({ product, usd })
    }
    if (out.length) return out
  }
  const total = num(o.totalUsd) ?? num(o.total_usd) ?? num(o.total) ?? num(o.amount) ?? num(o.amountUsd)
  return total ? [{ product: "all", usd: total }] : []
}

/** The per-client rows of one metering answer. Exported for tests. */
export function parseMetering(body: Record<string, unknown>): { rows: ZernioCostRow[]; total: number | null } {
  const rows: ZernioCostRow[] = []
  const attribution = obj(body.attribution)
  const totals = obj(body.totals)
  const total = num(totals?.total) ?? null

  if (attribution && Array.isArray(attribution.groups)) {
    for (const g of attribution.groups) {
      const group = obj(g)
      if (!group) continue
      const client =
        (typeof group.externalId === "string" && group.externalId) ||
        (typeof group.external_id === "string" && group.external_id) ||
        null
      for (const s of slice(group)) rows.push({ client, ...s })
    }
    for (const s of slice(attribution.unattributed)) rows.push({ client: null, ...s })
    return { rows, total }
  }

  // No split (e.g. Zernio said it isn't supported): keep the team totals as unattributed.
  if (totals) {
    for (const [product, v] of Object.entries(totals)) {
      const usd = num(v)
      if (usd && product !== "total") rows.push({ client: null, product, usd })
    }
  }
  return { rows, total }
}

/** The team snapshot (cents → dollars). Exported for tests. */
export function parseSnapshot(body: Record<string, unknown>) {
  const spend = obj(body.spend) ?? {}
  const usage = obj(body.usage) ?? {}
  const cents = (v: unknown) => {
    const n = num(v)
    return n === null ? null : Math.round(n) / 100
  }
  return {
    accounts: num(usage.connectedAccounts) ?? num(body.connectedAccounts),
    monthUsd: cents(spend.currentPeriodCents),
    creditUsd: cents(spend.creditsRemainingCents),
    xSpendUsd: cents(spend.xSpendCents),
    xLimitUsd: cents(spend.xSpendLimitCents),
  }
}

const iso = (d: Date) => d.toISOString().slice(0, 10)

/** [first day, last day] of the UTC month `offset` months from `now`, the current one ending today. */
function utcMonth(now: Date, offset: number) {
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
  const last = offset === 0 ? now : new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0))
  return { month: iso(first), from: iso(first), to: iso(last) }
}

async function metering(from: string, to: string) {
  const body = await request("GET", "/usage", loose, {
    query: { range: "custom", from, to, granularity: "total", groupBy: "profile" },
  })
  if (body.supported === false) throw new ZernioError("Zernio says spend data isn't available on this plan.", 0, "not_supported")
  return parseMetering(body)
}

export type ZernioCostsResult =
  | { ok: true; rows: number; monthUsd: number | null }
  | { ok: false; skipped: string }
  | { ok: false; error: string }

/**
 * Reads Zernio's costs and stores them. Skips when read in the last 20 hours unless `force`.
 * On the 1st to 3rd of a month, last month is read again first so its last days are final.
 */
export async function readZernioCosts(db: Db, { force = false } = {}): Promise<ZernioCostsResult> {
  if (!hasZernioApiKey()) return { ok: false, skipped: "ZERNIO_API_KEY is missing" }

  if (!force) {
    const { data } = await db.from("dfs_settings").select("zernio_costs_at").maybeSingle()
    const at = data?.zernio_costs_at ? Date.parse(data.zernio_costs_at) : 0
    if (Date.now() - at < 20 * 60 * 60 * 1000) return { ok: false, skipped: "read in the last 20 hours" }
  }

  try {
    const now = new Date()
    const snapshot = parseSnapshot(await request("GET", "/usage", loose))
    let stored = 0

    if (now.getUTCDate() <= 3) {
      const prev = utcMonth(now, -1)
      const p = await metering(prev.from, prev.to)
      const { data, error } = await db.rpc("zernio_costs_store", {
        p_month: prev.month,
        p_rows: p.rows as unknown as Json,
        p_snapshot: snapshot as unknown as Json,
      })
      if (error) throw new Error(error.message)
      stored += data ?? 0
    }

    const cur = utcMonth(now, 0)
    const m = await metering(cur.from, cur.to)
    const monthUsd = m.total ?? snapshot.monthUsd
    const { data, error } = await db.rpc("zernio_costs_store", {
      p_month: cur.month,
      p_rows: m.rows as unknown as Json,
      p_snapshot: { ...snapshot, monthUsd } as unknown as Json,
    })
    if (error) throw new Error(error.message)
    stored += data ?? 0
    return { ok: true, rows: stored, monthUsd }
  } catch (error) {
    const message =
      error instanceof ZernioError || error instanceof Error ? error.message : "Couldn't read Zernio's costs."
    await db.rpc("zernio_costs_failed", { p_error: message })
    return { ok: false, error: message }
  }
}
