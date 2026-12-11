import Link from "next/link"

import { ArrowUpRight, TriangleAlert } from "@/components/icons"
import { cn } from "@/lib/utils"

import { money } from "../labels"
import type { BudgetUse, CostSettings } from "../types"
import { RefreshZernioButton } from "./cost-buttons"

const when = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Phoenix",
})
const at = (iso: string | null) => (iso ? when.format(new Date(iso)) : null)

/**
 * This month against every budget (measured as the budget guards measure it), then the balances
 * and Zernio's own numbers. Read-only here: each budget links to where it is set.
 */
export function Budgets({
  budgets,
  settings,
  clientSlug,
  unpricedModels,
}: {
  budgets: BudgetUse[]
  settings: CostSettings
  clientSlug: string | null
  unpricedModels: string[]
}) {
  const z = settings.zernio
  const lowDfs = settings.dfsBalance !== null && settings.dfsBalance < settings.lowBalance
  const xLimit = z.xLimitUsd ?? 0

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {budgets.map((b) => {
          const pct = b.budget > 0 ? Math.min(b.spent / b.budget, 1) : 0
          const over = b.budget > 0 && b.spent >= b.budget
          const near = !over && pct >= 0.8
          return (
            <li key={b.key} className="flex flex-col gap-2 bg-card px-4 py-3">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="text-muted-foreground">{b.label}</span>
                {b.href && clientSlug && (
                  <Link
                    href={`/clients/${clientSlug}/${b.href}`}
                    className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Change <ArrowUpRight className="size-3" />
                  </Link>
                )}
              </div>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-lg font-semibold">{money(b.spent)}</span>
                <span className="text-sm text-muted-foreground">of {money(b.budget)}</span>
              </div>
              <div
                role="progressbar"
                aria-label={`${b.label} budget used`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pct * 100)}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn("h-full rounded-full", over ? "bg-destructive" : near ? "bg-chart-3" : "bg-chart-1")}
                  style={{ width: `${pct * 100}%` }}
                />
              </div>
              {(over || near) && (
                <span className={cn("flex items-center gap-1 text-xs", over ? "text-destructive" : "text-muted-foreground")}>
                  <TriangleAlert className="size-3.5" />
                  {over ? "Used up: new runs of this kind are paused." : "Over 80% used."}
                </span>
              )}
            </li>
          )
        })}
      </ul>

      <dl className="grid gap-px overflow-hidden rounded-lg border bg-border text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="DataForSEO balance" note={settings.dfsBalanceAt ? `Read ${at(settings.dfsBalanceAt)}` : "Not read yet"} warn={lowDfs ? `Below ${money(settings.lowBalance)}: top up soon.` : null}>
          {settings.dfsBalance === null ? "—" : money(settings.dfsBalance)}
        </Fact>
        <Fact label="Anthropic credit" note={settings.anthropicCreditAt ? `Entered ${at(settings.anthropicCreditAt)}` : "Not entered"}>
          {settings.anthropicCredit === null ? "—" : money(settings.anthropicCredit)}
        </Fact>
        <Fact
          label="Zernio this month"
          note={z.accounts !== null ? `${z.accounts} connected ${z.accounts === 1 ? "account" : "accounts"}${z.creditUsd !== null ? ` · ${money(z.creditUsd)} credit left` : ""}` : "Not read yet"}
        >
          {z.monthUsd === null ? "—" : money(z.monthUsd)}
        </Fact>
        <Fact
          label="X (Twitter) spend"
          note={xLimit > 0 ? `Limit ${money(xLimit)}` : "Paid per post from a prepaid balance"}
          warn={(z.xSpendUsd ?? 0) > 0 ? "X is costing money this month." : null}
        >
          {z.xSpendUsd === null ? "—" : money(z.xSpendUsd)}
        </Fact>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          {z.error ? (
            <span className="text-destructive">Zernio costs couldn&apos;t be read: {z.error}</span>
          ) : z.at ? (
            <>Zernio costs read {at(z.at)}. They&apos;re read once a day.</>
          ) : (
            <>Zernio costs are read once a day by the hourly job.</>
          )}
        </span>
        <RefreshZernioButton />
      </div>

      {unpricedModels.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-chart-3/40 bg-chart-3/10 px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            The price list doesn&apos;t know {unpricedModels.join(", ")}, so those Claude costs are guesses. Add the
            model&apos;s price to <code className="text-xs">src/lib/ai/claude.ts</code>.
          </span>
        </p>
      )}
    </div>
  )
}

function Fact({ label, note, warn, children }: { label: string; note: string; warn?: string | null; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 bg-card px-4 py-3">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
      <dd className="text-xs text-muted-foreground">{note}</dd>
      {warn && (
        <dd className="flex items-center gap-1 text-xs text-destructive">
          <TriangleAlert className="size-3.5" />
          {warn}
        </dd>
      )}
    </div>
  )
}
