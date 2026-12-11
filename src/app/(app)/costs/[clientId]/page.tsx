import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { z } from "zod"

import { ArrowUpRight } from "@/components/icons"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader, Section } from "@/components/layout/page-header"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ExportCsvButton } from "@/features/costs/components/cost-buttons"
import { Empty, MonthSwitch, Tiles } from "@/features/costs/components/parts"
import {
  AREA_LABELS,
  AREA_SEGMENT,
  featureLabel,
  money,
  platformLabel,
  productLabel,
} from "@/features/costs/labels"
import { getClientCosts } from "@/features/costs/queries"
import { getCurrentMember } from "@/lib/auth"
import { addMonths, agencyMonth, formatDay, formatMonth, parseMonth } from "@/lib/dates"
import { findAgencyItem } from "@/lib/navigation"
import { can } from "@/lib/roles"

export const metadata: Metadata = { title: "Client costs" }

type Props = {
  params: Promise<{ clientId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const FIRST_MONTH = "2026-11-01"

const dayTime = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Phoenix",
})

export default function ClientCostsPage(props: Props) {
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={null}>
        <AccessGuard item={findAgencyItem("costs")!} />
      </Suspense>
      <Suspense
        fallback={
          <div className="flex flex-col gap-10">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-[280px] w-full rounded-lg" />
          </div>
        }
      >
        <Content {...props} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Props) {
  const member = await getCurrentMember()
  if (!can(member.role, "costs.view")) return null
  const [{ clientId }, search] = await Promise.all([params, searchParams])
  if (!z.uuid().safeParse(clientId).success) notFound()

  const currentMonth = agencyMonth()
  const raw = Array.isArray(search.month) ? search.month[0] : search.month
  const month = parseMonth(raw, currentMonth) ?? currentMonth
  const monthParam = month === currentMonth ? null : month.slice(0, 7)

  const data = await getClientCosts(clientId, month)
  if (!data?.client?.id) notFound()
  // An id that was never a client comes back as an empty "Deleted client".
  if (data.client.deleted && data.client.name === "Deleted client" && data.totals.total === 0 && data.calls.length === 0) notFound()

  const c = data.client
  const t = data.totals
  const base = `/costs/${c.id}`
  const hrefFor = (m: string) => (m === currentMonth ? base : `${base}?month=${m.slice(0, 7)}`)
  const prev = addMonths(month, -1)
  const next = addMonths(month, 1)
  const clientHref = !c.deleted && c.slug ? `/clients/${c.slug}` : null
  const back = `/costs${monthParam ? `?month=${monthParam}` : ""}`
  const avg = data.history.length ? data.history.reduce((s, h) => s + h.total, 0) / data.history.length : 0
  const areas = [...data.areas].sort((a, b) => b.dfs + b.ai - (a.dfs + a.ai))
  const areaMax = Math.max(...areas.map((a) => a.dfs + a.ai), 0.0001)

  const csv = data.calls.map((r) => ({
    at: r.at,
    source: r.source === "dataforseo" ? "DataForSEO" : "Claude",
    what: featureLabel(r.feature),
    detail: r.detail,
    usd: r.usd.toFixed(6),
  }))

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={back} className="hover:text-foreground">
            ← Costs
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {c.name}
            {c.deleted && <Badge variant="outline">Deleted</Badge>}
          </span>
        }
        description={
          c.deleted
            ? "This client was deleted. Its costs stay here so past months still add up."
            : "Everything this client cost us in the month, and where it went."
        }
        actions={
          <>
            <MonthSwitch month={month} hrefFor={hrefFor} prev={prev >= FIRST_MONTH ? prev : null} next={next <= currentMonth ? next : null} />
            <ExportCsvButton rows={csv} filename={`costs-${c.slug ?? c.id}-${month.slice(0, 7)}.csv`} />
            {clientHref && (
              <Link href={clientHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                Client page <ArrowUpRight className="size-3.5" />
              </Link>
            )}
          </>
        }
      />

      <Tiles
        items={[
          {
            key: "total",
            label: `Total for ${formatMonth(month)}`,
            value: money(t.total),
            note: data.history.some((h) => h.total > 0) ? `Average of the 3 months before: ${money(avg)}` : undefined,
          },
          { key: "dfs", label: "DataForSEO", value: money(t.dfs) },
          { key: "ai", label: "Claude", value: money(t.ai) },
          { key: "zernio", label: "Zernio", value: money(t.zernio) },
          {
            key: "other",
            label: "Paid links and fixed share",
            value: money(t.links + t.fixed),
            note: `${money(t.links)} links · ${money(t.fixed)} fixed`,
          },
        ]}
      />

      <Section title="Where the money went" description="DataForSEO and Claude by the part of the work that used them.">
        {areas.length === 0 ? (
          <Empty>No DataForSEO or Claude costs this month.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <caption className="sr-only">Costs by area</caption>
              <thead>
                <tr className="bg-muted text-xs text-muted-foreground">
                  <th scope="col" className="px-3 py-2 text-left font-medium">Area</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">DataForSEO</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Claude</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Calls</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
                  <th scope="col" className="hidden w-[24%] px-3 py-2 md:table-cell"><span className="sr-only">Share</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {areas.map((a) => {
                  const seg = AREA_SEGMENT[a.area]
                  const total = a.dfs + a.ai
                  return (
                    <tr key={a.area}>
                      <td className="px-3 py-2.5">
                        {clientHref && seg ? (
                          <Link href={`${clientHref}/${seg}`} className="font-medium hover:underline">
                            {AREA_LABELS[a.area] ?? a.area}
                          </Link>
                        ) : (
                          <span className="font-medium">{AREA_LABELS[a.area] ?? a.area}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{a.dfs ? money(a.dfs) : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{a.ai ? money(a.ai) : "—"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{a.calls}</td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums">{money(total)}</td>
                      <td className="hidden px-3 py-2.5 md:table-cell">
                        <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-[4px] bg-muted" aria-hidden>
                          {a.dfs > 0 && <span className="h-full bg-chart-1" title={`DataForSEO: ${money(a.dfs)}`} style={{ width: `${(a.dfs / areaMax) * 100}%` }} />}
                          {a.ai > 0 && <span className="h-full bg-chart-2" title={`Claude: ${money(a.ai)}`} style={{ width: `${(a.ai / areaMax) * 100}%` }} />}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Zernio" description="This client's share of Zernio's bill, and its connected accounts.">
          <div className="flex flex-col gap-3">
            {data.zernio.length === 0 ? (
              <Empty>No Zernio costs recorded for this client this month.</Empty>
            ) : (
              <ul className="divide-y rounded-lg border bg-card text-sm">
                {data.zernio.map((z) => (
                  <li key={z.product} className="flex justify-between gap-3 px-4 py-2.5">
                    <span>{productLabel(z.product)}</span>
                    <span className="tabular-nums">{money(z.usd)}</span>
                  </li>
                ))}
              </ul>
            )}
            {data.accounts.length > 0 && (
              <ul className="divide-y rounded-lg border bg-card text-sm">
                {data.accounts.map((a, i) => (
                  <li key={`${a.platform}-${i}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-4 py-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="font-medium">{platformLabel(a.platform)}</span>
                      {a.name && <span className="truncate text-muted-foreground">{a.name}</span>}
                      {a.platform === "twitter" && <Badge variant="outline">Paid per post</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {a.days} {a.days === 1 ? "day" : "days"} this month
                      {a.status === "needs_reconnect" ? " · needs reconnecting" : a.status === "removed" ? " · removed" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>

        <Section title="Paid links" description="Links bought for this client, by the date they were sent.">
          {data.links.length === 0 ? (
            <Empty>No paid links this month.</Empty>
          ) : (
            <ul className="divide-y rounded-lg border bg-card text-sm">
              {data.links.map((l) => (
                <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{l.url ?? "Link"}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDay(l.on)}
                      {l.note ? ` · ${l.note}` : ""}
                    </span>
                  </span>
                  <span className="tabular-nums">{money(l.usd)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      {data.runs.length > 0 && (
        <Section title="Most expensive runs" description="The checks and runs that cost the most this month.">
          <ul className="divide-y rounded-lg border bg-card text-sm">
            {data.runs.map((r) => (
              <li key={r.ref} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-4 py-2.5">
                <span className="flex flex-col">
                  <span className="font-medium">{featureLabel(r.feature)}</span>
                  <span className="text-xs text-muted-foreground">
                    {dayTime.format(new Date(r.at))} · {r.calls} {r.calls === 1 ? "call" : "calls"}
                  </span>
                </span>
                <span className="tabular-nums">{money(r.usd)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Every paid call" description="The latest 200 DataForSEO and Claude calls for this client this month.">
        {data.calls.length === 0 ? (
          <Empty>No paid calls this month.</Empty>
        ) : (
          <details className="rounded-lg border bg-card">
            <summary className="cursor-pointer px-4 py-2.5 text-sm text-muted-foreground hover:text-foreground">
              Show {data.calls.length} {data.calls.length === 1 ? "call" : "calls"}
            </summary>
            <div className="overflow-x-auto border-t">
              <table className="w-full text-sm">
                <caption className="sr-only">Paid calls</caption>
                <thead>
                  <tr className="bg-muted text-xs text-muted-foreground">
                    <th scope="col" className="px-3 py-2 text-left font-medium">When</th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">Service</th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">What</th>
                    <th scope="col" className="px-3 py-2 text-left font-medium">Detail</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.calls.map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{dayTime.format(new Date(r.at))}</td>
                      <td className="px-3 py-2">{r.source === "dataforseo" ? "DataForSEO" : "Claude"}</td>
                      <td className="px-3 py-2">{featureLabel(r.feature)}</td>
                      <td className="max-w-[320px] truncate px-3 py-2 font-mono text-xs text-muted-foreground">{r.detail}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(r.usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </Section>
    </>
  )
}
