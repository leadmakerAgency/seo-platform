import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

import { money } from "../labels"
import type { CostsMonth } from "../types"
import { Change, KindBar, KindLegend } from "./parts"

const cell = "px-3 py-2.5 text-right tabular-nums whitespace-nowrap"

/**
 * Every client's cost for the month, biggest first, then the costs no single client caused
 * (Shared) and the fixed bills that aren't split. The footer adds up to the page total.
 */
export function ClientsTable({ data, monthParam }: { data: CostsMonth; monthParam: string | null }) {
  const rows = [...data.clients].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
  const max = Math.max(...rows.map((r) => r.total), 0.0001)
  const shared = data.shared
  const sharedTotal = shared.dfs + shared.ai + shared.zernio + shared.links
  const t = data.totals
  const href = (id: string) => `/costs/${id}${monthParam ? `?month=${monthParam}` : ""}`
  const showFixed = data.fixed.total > 0

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Cost per client this month</caption>
          <thead>
            <tr className="bg-muted text-xs text-muted-foreground">
              <th scope="col" className="px-3 py-2 text-left font-medium">Client</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">DataForSEO</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Claude</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Zernio</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Paid links</th>
              {showFixed && <th scope="col" className="px-3 py-2 text-right font-medium">Fixed share</th>}
              <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
              <th scope="col" className="hidden w-[22%] px-3 py-2 text-left font-medium md:table-cell">
                <span className="sr-only">Share of the biggest</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-muted/40">
                <td className="px-3 py-2.5">
                  <div className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-2">
                      <Link href={href(r.id)} className="font-medium hover:underline">
                        {r.name}
                      </Link>
                      {r.deleted && <Badge variant="outline">Deleted</Badge>}
                      {!r.deleted && r.stage && r.stage !== "active" && r.stage !== "onboarding" && (
                        <Badge variant="outline" className="capitalize">{r.stage}</Badge>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <Change now={r.total} before={r.prevTotal} />
                    </span>
                  </div>
                </td>
                <Amount v={r.dfs} />
                <Amount v={r.ai} />
                <Amount v={r.zernio} />
                <Amount v={r.links} />
                {showFixed && <Amount v={r.fixed} />}
                <td className={cn(cell, "font-medium")}>{money(r.total)}</td>
                <td className="hidden px-3 py-2.5 md:table-cell">
                  <KindBar
                    label={r.name}
                    max={max}
                    parts={{ dfs: r.dfs, ai: r.ai, zernio: r.zernio, links: r.links, fixed: r.fixed }}
                  />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={showFixed ? 8 : 7} className="px-3 py-6 text-center text-muted-foreground">
                  No client costs this month yet.
                </td>
              </tr>
            )}
            {sharedTotal > 0 && (
              <tr className="bg-muted/20">
                <td className="px-3 py-2.5">
                  <div className="flex flex-col">
                    <span className="font-medium">Shared</span>
                    <span className="text-xs text-muted-foreground">
                      Background checks, catalog checks and Zernio costs no single client caused
                    </span>
                  </div>
                </td>
                <Amount v={shared.dfs} />
                <Amount v={shared.ai} />
                <Amount v={shared.zernio} />
                <Amount v={shared.links} />
                {showFixed && <Amount v={0} />}
                <td className={cn(cell, "font-medium")}>{money(sharedTotal)}</td>
                <td className="hidden md:table-cell" />
              </tr>
            )}
            {data.fixed.notSplit > 0 && (
              <tr className="bg-muted/20">
                <td className="px-3 py-2.5">
                  <div className="flex flex-col">
                    <span className="font-medium">Fixed bills (not split)</span>
                    <span className="text-xs text-muted-foreground">Bills you chose not to share across clients</span>
                  </div>
                </td>
                <Amount v={0} />
                <Amount v={0} />
                <Amount v={0} />
                <Amount v={0} />
                <Amount v={data.fixed.notSplit} />
                <td className={cn(cell, "font-medium")}>{money(data.fixed.notSplit)}</td>
                <td className="hidden md:table-cell" />
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted font-medium">
              <td className="px-3 py-2.5">Total</td>
              <td className={cell}>{money(t.dfs)}</td>
              <td className={cell}>{money(t.ai)}</td>
              <td className={cell}>{money(t.zernio)}</td>
              <td className={cell}>{money(t.links)}</td>
              {showFixed && <td className={cell}>{money(t.fixed)}</td>}
              <td className={cell}>{money(t.total)}</td>
              <td className="hidden md:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>
      <KindLegend />
    </div>
  )
}

function Amount({ v }: { v: number }) {
  return <td className={cn(cell, v === 0 && "text-muted-foreground/60")}>{v === 0 ? "—" : money(v)}</td>
}
