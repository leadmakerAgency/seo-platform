import type { Metadata } from "next"
import { Suspense } from "react"

import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader, Section } from "@/components/layout/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { Budgets } from "@/features/costs/components/budgets"
import { ClientsTable } from "@/features/costs/components/clients-table"
import { ExportCsvButton } from "@/features/costs/components/cost-buttons"
import { FixedCosts } from "@/features/costs/components/fixed-costs"
import { HistoryChart } from "@/features/costs/components/history-chart"
import { Change, MonthSwitch, Tiles } from "@/features/costs/components/parts"
import { forecast } from "@/features/costs/forecast"
import { money } from "@/features/costs/labels"
import {
  getBudgets,
  getCostSettings,
  getCostsHistory,
  getCostsMonth,
  getFixedCosts,
  getUnpricedModels,
} from "@/features/costs/queries"
import { getCurrentMember } from "@/lib/auth"
import { addMonths, agencyMonth, agencyToday, formatMonth, parseMonth } from "@/lib/dates"
import { findAgencyItem } from "@/lib/navigation"
import { can } from "@/lib/roles"

export const metadata: Metadata = { title: "Costs" }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** Costs data starts here (the ledgers began in November 2026). */
const FIRST_MONTH = "2026-11-01"

export default function CostsPage({ searchParams }: Props) {
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={null}>
        <AccessGuard item={findAgencyItem("costs")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ searchParams }: Props) {
  // AccessGuard sends everyone else away; render nothing for them meanwhile.
  const member = await getCurrentMember()
  if (!can(member.role, "costs.view")) return null
  const search = await searchParams
  const currentMonth = agencyMonth()
  const raw = Array.isArray(search.month) ? search.month[0] : search.month
  const month = parseMonth(raw, currentMonth) ?? currentMonth
  const isCurrent = month === currentMonth
  const monthParam = isCurrent ? null : month.slice(0, 7)

  const [data, history, budgets, settings, fixed, unpriced] = await Promise.all([
    getCostsMonth(month),
    getCostsHistory(6),
    getBudgets(),
    getCostSettings(),
    getFixedCosts(),
    getUnpricedModels(month),
  ])

  const t = data.totals
  const p = data.prevTotals
  const pace = isCurrent ? forecast(data, agencyToday()) : null
  const prev = addMonths(month, -1)
  const next = addMonths(month, 1)
  const hrefFor = (m: string) => (m === currentMonth ? "/costs" : `/costs?month=${m.slice(0, 7)}`)
  const firstSlug = data.clients.find((c) => !c.deleted && c.slug)?.slug ?? null

  const csv = [
    ...data.clients.map((c) => ({
      month: month.slice(0, 7),
      client: c.name,
      status: c.deleted ? "deleted" : (c.stage ?? ""),
      dataforseo_usd: c.dfs.toFixed(4),
      claude_usd: c.ai.toFixed(4),
      zernio_usd: c.zernio.toFixed(4),
      paid_links_usd: c.links.toFixed(2),
      fixed_share_usd: c.fixed.toFixed(2),
      total_usd: c.total.toFixed(4),
    })),
    {
      month: month.slice(0, 7),
      client: "Shared",
      status: "",
      dataforseo_usd: data.shared.dfs.toFixed(4),
      claude_usd: data.shared.ai.toFixed(4),
      zernio_usd: data.shared.zernio.toFixed(4),
      paid_links_usd: data.shared.links.toFixed(2),
      fixed_share_usd: data.fixed.notSplit.toFixed(2),
      total_usd: (data.shared.dfs + data.shared.ai + data.shared.zernio + data.shared.links + data.fixed.notSplit).toFixed(4),
    },
  ]

  return (
    <>
      <PageHeader
        title="Costs"
        description="What we spend on each client every month: DataForSEO searches, Claude writing, Zernio accounts, paid links and our fixed bills. Only admins see this page."
        actions={
          <>
            <MonthSwitch month={month} hrefFor={hrefFor} prev={prev >= FIRST_MONTH ? prev : null} next={next <= currentMonth ? next : null} />
            <ExportCsvButton rows={csv} filename={`costs-${month.slice(0, 7)}.csv`} />
          </>
        }
      />

      <Tiles
        items={[
          {
            key: "total",
            label: isCurrent ? "Spent so far" : `Total for ${formatMonth(month)}`,
            value: money(t.total),
            note: pace ? <>On track for about {money(pace)} this month</> : <Change now={t.total} before={p.total} />,
          },
          { key: "dfs", label: "DataForSEO", value: money(t.dfs), note: <Change now={t.dfs} before={p.dfs} /> },
          { key: "ai", label: "Claude", value: money(t.ai), note: <Change now={t.ai} before={p.ai} /> },
          {
            key: "zernio",
            label: "Zernio",
            value: money(t.zernio),
            note: settings.zernio.at ? <Change now={t.zernio} before={p.zernio} /> : "Shows after the first daily read",
          },
          {
            key: "fixed",
            label: "Fixed bills and links",
            value: money(t.fixed + t.links),
            note: `${money(t.fixed)} bills · ${money(t.links)} paid links`,
          },
        ]}
      />

      <Section
        title="By client"
        description="Each client's own costs, biggest first. Fixed bills you split are shared equally across clients that are onboarding or active. Open a client to see where the money went."
      >
        <ClientsTable data={data} monthParam={monthParam} />
      </Section>

      <Section title="Last 6 months" description="Everything we paid each month, by kind.">
        <HistoryChart months={history} current={month} />
      </Section>

      <Section title="Budgets and balances" description="This month against each budget. When a budget is used up, new runs of that kind wait for next month or a higher budget.">
        <Budgets budgets={budgets} settings={settings} clientSlug={firstSlug} unpricedModels={unpriced} />
      </Section>

      <Section
        title="Fixed bills"
        description={`Monthly costs the app can't read on its own, like hosting and tools.${data.fixed.activeClients ? ` Split bills are shared by ${data.fixed.activeClients} active ${data.fixed.activeClients === 1 ? "client" : "clients"} this month (${money(data.fixed.perClient)} each).` : ""}`}
      >
        <FixedCosts items={fixed} currentMonth={currentMonth} />
      </Section>
    </>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-10">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-24 w-full rounded-lg" />
      <Skeleton className="h-[320px] w-full rounded-lg" />
    </div>
  )
}
