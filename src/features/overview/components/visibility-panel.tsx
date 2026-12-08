import {
  ArrowRight,
  Globe,
  MapPinned,
  Minus,
  Radar,
  SearchX,
  TrendingDown,
  TrendingUp,
  type IconComponent,
} from "@/components/icons"
import Link from "next/link"

import { placeLabel } from "@/features/rankings/place-names"
import { formatNumber, formatRelative } from "@/lib/format"
import { clientHref } from "@/lib/navigation"
import { cn } from "@/lib/utils"
import { PLACES, type PlaceKey } from "../constants"
import type { MarketVisibility, PlaceStats, Visibility } from "../queries"
import { DuoIcon } from "./duo-icon"

/** One icon per place. */
const PLACE_ICON: Record<PlaceKey, IconComponent> = {
  website: Globe,
  map: MapPinned,
  ai: Radar,
}

/**
 * "Where they show up": website (Google top 10), map pack (top 3) and AI answers,
 * each against the first check after the client started. Empty until the
 * Rankings / AI visibility checks have run — nothing is estimated.
 */
export function VisibilityPanel({
  visibility,
  slug,
  now,
}: {
  visibility: Visibility
  slug: string
  now: Date
}) {
  const cells: { key: PlaceKey; stats: PlaceStats | null; extra?: string }[] = [
    {
      key: "website",
      stats: visibility.website,
      extra:
        [
          visibility.bing ? `Bing: ${visibility.bing.current} of ${visibility.bing.outOf} in the top 10` : null,
          visibility.scan && visibility.scan.total > 0
            ? `Ranks for ${visibility.scan.total} keywords, ${visibility.scan.pageOne} on page 1, ${visibility.scan.quickWin} quick wins`
            : null,
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
    },
    { key: "map", stats: visibility.map },
    { key: "ai", stats: visibility.ai },
  ]

  const grid = (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-3">
      {cells.map(({ key, stats, extra }) => (
        <PlaceCell key={key} place={key} stats={stats} extra={extra} slug={slug} now={now} />
      ))}
    </div>
  )
  if (visibility.markets.length < 2) return grid
  return (
    <div className="flex flex-col gap-3">
      {grid}
      <Locations markets={visibility.markets} slug={slug} now={now} />
    </div>
  )
}

/** Rankings per search location, home first (only when the client has more than one). */
function Locations({ markets, slug, now }: { markets: MarketVisibility[]; slug: string; now: Date }) {
  const home = markets.find((m) => m.isHome)
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm leading-5 font-semibold">By search location</h3>
        <p className="text-[13px] text-muted-foreground">
          {home
            ? `The website and map numbers above are for ${placeLabel(home.locationName)}, the home location.`
            : "Rankings are checked in each of these places."}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Rankings by search location</caption>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-medium">Location</th>
              <th scope="col" className="py-2 pr-3 font-medium">Google top 10</th>
              <th scope="col" className="py-2 pr-3 font-medium">Map pack top 3</th>
              <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">Last checked</th>
            </tr>
          </thead>
          <tbody>
            {markets.map((m) => {
              const last = m.website?.lastCheckedAt ?? m.map?.lastCheckedAt ?? null
              return (
                <tr key={m.id} className="border-b last:border-0">
                  <th scope="row" className="py-2 pr-3 text-left font-medium">
                    <Link
                      href={`${clientHref(slug, "rankings")}?tab=keywords${m.isHome ? "" : `&market=${m.slug}`}`}
                      className="underline-offset-2 hover:underline"
                    >
                      {placeLabel(m.locationName)}
                    </Link>
                    {m.isHome && <span className="ml-1.5 text-xs font-normal text-muted-foreground">Home</span>}
                  </th>
                  <td className="py-2 pr-3">
                    <Count stats={m.website} />
                  </td>
                  <td className="py-2 pr-3">
                    <Count stats={m.map} />
                  </td>
                  <td className="hidden py-2 pr-3 text-muted-foreground sm:table-cell">
                    {last ? formatRelative(last, now) : "Not checked yet"}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** "3/20 · +2 since the start", like for like when the keyword list changed. */
function Count({ stats }: { stats: PlaceStats | null }) {
  if (!stats) return <span className="text-muted-foreground">Not checked</span>
  const sameSet = stats.compared !== null && stats.compared !== stats.outOf && stats.compared > 0
  const diff =
    stats.checks >= 2 && stats.baseline !== null
      ? (sameSet && stats.currentCompared !== null ? stats.currentCompared : stats.current) - stats.baseline
      : null
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
      <span>
        {formatNumber(stats.current)}
        <span className="text-muted-foreground">/{formatNumber(stats.outOf)}</span>
      </span>
      {diff !== null && (
        <span
          className={cn(
            "text-xs font-medium",
            diff > 0 ? "text-success" : diff < 0 ? "text-danger" : "text-muted-foreground",
          )}
        >
          {diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : "Same"} since the start
        </span>
      )}
    </span>
  )
}

function PlaceCell({
  place,
  stats,
  extra,
  slug,
  now,
}: {
  place: PlaceKey
  stats: PlaceStats | null
  extra?: string
  slug: string
  now: Date
}) {
  const meta = PLACES[place]
  const PlaceIcon = PLACE_ICON[place]
  const share = stats && stats.outOf > 0 ? Math.min(100, (stats.current / stats.outOf) * 100) : 0
  return (
    <section className="flex flex-col gap-4 bg-card px-4 pt-4 pb-4">
      <div className="flex items-center gap-2.5">
        <DuoIcon icon={PlaceIcon} className="size-6" />
        <h3 className="text-sm leading-5 font-semibold">{meta.title}</h3>
      </div>

      {stats ? (
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-[26px] leading-[30px] font-semibold tracking-tight tabular-nums">
            {formatNumber(stats.current)}
            <span className="text-muted-foreground"> / {formatNumber(stats.outOf)}</span>
          </p>
          <p className="text-[13px] font-medium">{meta.unit}</p>
          <span
            role="progressbar"
            aria-label={`${meta.title}: ${stats.current} of ${stats.outOf}`}
            aria-valuemin={0}
            aria-valuemax={stats.outOf}
            aria-valuenow={stats.current}
            className="relative my-1 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-icon-ink"
              style={{ width: `${share}%` }}
            />
          </span>
          <Change stats={stats} />
          {extra && <p className="text-[13px] text-muted-foreground">{extra}</p>}
          <p className="text-xs text-muted-foreground">
            Last checked {formatRelative(stats.lastCheckedAt, now)}
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-md border border-dashed bg-background px-3 py-2.5">
          <SearchX aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium">No checks yet</p>
            <p className="text-[13px] text-muted-foreground">{meta.empty}</p>
          </div>
        </div>
      )}

      <p className="text-[13px] text-muted-foreground">{meta.explain}</p>
      <Link
        href={clientHref(slug, meta.link.segment)}
        className="mt-auto inline-flex w-fit items-center gap-1 text-[13px] font-medium text-brand underline-offset-2 hover:underline"
      >
        {meta.link.label}
        <ArrowRight className="size-3.5" />
      </Link>
    </section>
  )
}

/** Compared with the first check since the client started. */
function Change({ stats }: { stats: PlaceStats }) {
  if (stats.checks < 2 || stats.baseline === null) {
    return (
      <p className="text-[13px] text-muted-foreground">First check, so nothing to compare yet</p>
    )
  }
  // Like for like: the baseline counts only keywords that were in both checks. When the
  // keyword list changed since then, say how many were compared.
  const sameSet = stats.compared !== null && stats.compared !== stats.outOf && stats.compared > 0
  const diff =
    (sameSet && stats.currentCompared !== null ? stats.currentCompared : stats.current) -
    stats.baseline
  const Icon = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus
  return (
    <p
      className={cn(
        "flex items-center gap-1 text-[13px] font-medium",
        diff > 0 ? "text-success" : diff < 0 ? "text-danger" : "text-muted-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {sameSet
        ? diff === 0
          ? `Same as at the start (${stats.baseline}), on the same ${stats.compared} keywords`
          : `${diff > 0 ? "Up" : "Down"} from ${stats.baseline} to ${stats.baseline + diff} since the start, on the same ${stats.compared} keywords`
        : diff > 0
          ? `Up from ${stats.baseline} at the start`
          : diff < 0
            ? `Down from ${stats.baseline} at the start`
            : `Same as at the start (${stats.baseline})`}
    </p>
  )
}
