/** Shapes returned by the costs_* database functions (supabase/migrations/0109_costs.sql). */

export type Spend = { dfs: number; ai: number; zernio: number; links: number }

export type CostClientRow = Spend & {
  id: string
  name: string
  slug: string | null
  deleted: boolean
  stage: string | null
  fixed: number
  total: number
  calls: number
  prevTotal: number
}

export type CostsMonth = {
  month: string
  clients: CostClientRow[]
  shared: Spend
  fixed: { total: number; split: number; notSplit: number; activeClients: number; perClient: number }
  totals: Spend & { fixed: number; total: number }
  prevTotals: Spend & { fixed: number; total: number }
}

export type CostsHistoryMonth = Spend & { month: string; fixed: number }

export type ClientCosts = {
  month: string
  client: { id: string; name: string; slug: string | null; deleted: boolean; stage: string | null }
  totals: Spend & { fixed: number; total: number }
  history: { month: string; total: number }[]
  areas: { area: string; dfs: number; ai: number; calls: number }[]
  zernio: { product: string; usd: number }[]
  links: { id: string; usd: number; note: string | null; url: string | null; on: string }[]
  accounts: { platform: string; name: string | null; status: string; days: number }[]
  runs: { ref: string; feature: string | null; area: string; usd: number; calls: number; at: string }[]
  calls: { source: "dataforseo" | "claude"; at: string; feature: string | null; detail: string; usd: number }[]
  fixedPerClient: number
}

export type FixedCost = {
  id: string
  name: string
  amount_usd: number
  starts_month: string
  ends_month: string | null
  split: "none" | "even_active"
  note: string | null
}

export type CostSettings = {
  dfsBudget: number
  dfsBalance: number | null
  dfsBalanceAt: string | null
  lowBalance: number
  aiBudget: number
  backlinksBudget: number
  aiSearchBudget: number
  aivBudget: number
  anthropicCredit: number | null
  anthropicCreditAt: string | null
  zernio: {
    accounts: number | null
    monthUsd: number | null
    creditUsd: number | null
    xSpendUsd: number | null
    xLimitUsd: number | null
    at: string | null
    error: string | null
  }
}

/** Spent this month against each budget, from the same ledgers the budget guards read. */
export type BudgetUse = { key: string; label: string; spent: number; budget: number; href: string }
