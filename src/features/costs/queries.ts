import "server-only"

import { cache } from "react"

import { hasClaudePrice } from "@/lib/ai/claude"
import { createSupabaseServerClient } from "@/lib/supabase/server"

import type { BudgetUse, ClientCosts, CostSettings, CostsHistoryMonth, CostsMonth, FixedCost } from "./types"

/** Postgres numerics arrive as numbers or strings inside jsonb; make every amount a number. */
function numbers<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value), (key, v) =>
    typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && !/(id|slug|name|month|at|on|ref)$/i.test(key) ? Number(v) : v,
  ) as T
}

export const getCostsMonth = cache(async (month: string): Promise<CostsMonth> => {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("costs_month", { p_month: month })
  if (error) throw new Error(`Could not load costs: ${error.message}`)
  return numbers<CostsMonth>(data)
})

export const getCostsHistory = cache(async (months = 6): Promise<CostsHistoryMonth[]> => {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("costs_history", { p_months: months })
  if (error) throw new Error(`Could not load cost history: ${error.message}`)
  return numbers<CostsHistoryMonth[]>(data)
})

export const getClientCosts = cache(async (clientId: string, month: string): Promise<ClientCosts> => {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("costs_client_month", { p_client: clientId, p_month: month })
  if (error) throw new Error(`Could not load this client's costs: ${error.message}`)
  return numbers<ClientCosts>(data)
})

/** This month's paid spend for one client (null when the viewer isn't an admin). */
export async function getClientCostTotal(clientId: string, month: string): Promise<number | null> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("costs_client_total", { p_client: clientId, p_month: month })
  if (error || data === null) return null
  return Number(data)
}

export const getCostSettings = cache(async (): Promise<CostSettings> => {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("dfs_settings")
    .select(
      "monthly_budget_usd, last_balance_usd, last_balance_at, low_balance_usd, ai_monthly_budget_usd, backlinks_budget_usd, ai_search_monthly_budget_usd, aiv_monthly_budget_usd, anthropic_credit_usd, anthropic_credit_at, zernio_accounts, zernio_month_usd, zernio_credit_usd, zernio_x_spend_usd, zernio_x_limit_usd, zernio_costs_at, zernio_costs_error",
    )
    .maybeSingle()
  if (error) throw new Error(`Could not load cost settings: ${error.message}`)
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return {
    dfsBudget: n(data?.monthly_budget_usd) ?? 0,
    dfsBalance: n(data?.last_balance_usd),
    dfsBalanceAt: data?.last_balance_at ?? null,
    lowBalance: n(data?.low_balance_usd) ?? 0,
    aiBudget: n(data?.ai_monthly_budget_usd) ?? 0,
    backlinksBudget: n(data?.backlinks_budget_usd) ?? 0,
    aiSearchBudget: n(data?.ai_search_monthly_budget_usd) ?? 0,
    aivBudget: n(data?.aiv_monthly_budget_usd) ?? 0,
    anthropicCredit: n(data?.anthropic_credit_usd),
    anthropicCreditAt: data?.anthropic_credit_at ?? null,
    zernio: {
      accounts: n(data?.zernio_accounts),
      monthUsd: n(data?.zernio_month_usd),
      creditUsd: n(data?.zernio_credit_usd),
      xSpendUsd: n(data?.zernio_x_spend_usd),
      xLimitUsd: n(data?.zernio_x_limit_usd),
      at: data?.zernio_costs_at ?? null,
      error: data?.zernio_costs_error ?? null,
    },
  }
})

const BUDGET_META: Record<string, { label: string; href: string }> = {
  // href: the client page segment where the budget is edited (budgets are agency-wide, so any
  // client's settings tab works). Empty: no screen edits it yet.
  dataforseo: { label: "DataForSEO (all of it)", href: "rankings?tab=settings" },
  claude: { label: "Claude (all AI)", href: "" },
  backlinks: { label: "Backlinks (DataForSEO)", href: "" },
  ai_search: { label: "Backlinks AI search", href: "" },
  ai_visibility: { label: "AI visibility", href: "ai-visibility?tab=settings" },
}

/** Every budget with this month's spend, measured exactly as the budget guards measure it. */
export const getBudgets = cache(async (): Promise<BudgetUse[]> => {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc("costs_budgets")
  if (error) throw new Error(`Could not load budgets: ${error.message}`)
  return numbers<{ key: string; spent: number; budget: number }[]>(data).map((b) => ({
    ...b,
    label: BUDGET_META[b.key]?.label ?? b.key,
    href: BUDGET_META[b.key]?.href ?? "",
  }))
})

export const getFixedCosts = cache(async (): Promise<FixedCost[]> => {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from("fixed_costs")
    .select("id, name, amount_usd, starts_month, ends_month, split, note")
    .order("ends_month", { nullsFirst: true })
    .order("name")
  if (error) throw new Error(`Could not load fixed bills: ${error.message}`)
  return (data ?? []).map((f) => ({ ...f, amount_usd: Number(f.amount_usd), split: f.split as FixedCost["split"] }))
})

/** Claude models used this month that the price table doesn't know (their cost is a guess). */
export async function getUnpricedModels(month: string): Promise<string[]> {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase.from("ai_calls").select("model").gte("created_at", `${month}T00:00:00-07:00`).limit(5000)
  const models = new Set((data ?? []).map((r) => r.model))
  return [...models].filter((m) => !hasClaudePrice(m)).sort()
}
