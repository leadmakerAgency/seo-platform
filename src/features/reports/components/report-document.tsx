import type { ReactNode } from "react"

import { LeadMakerMark } from "@/components/brand/leadmaker-mark"
import { StatusTag } from "@/components/common/status"
import { formatMonth } from "@/lib/dates"
import { displayUrl, formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  aiFigures,
  backlinkFigures,
  CLIENT_EMPTY,
  gbpFigures,
  rankingBars,
  rankingFigures,
  reviewFigures,
  sectionState,
  siteLabel,
  summaryFigures,
  trafficFigures,
  keywordGroups,
  visibleSections,
} from "../figures"
import { SECTION_TITLES, type RankingsBlock, type ReportData, type ReportNarrative, type SectionKey, type SectionState } from "../types"
import { BandBar, BandLegend, Change, dayLabel, fmt, pct, plural, Points, pos, Sub, Table, Tiles, WeekBars } from "./report-parts"

/**
 * The report as people read it on screen: the team page shows it with hide switches and
 * team-only notes, the client page (/report/<token>) shows the same thing without them.
 * docs/plans/monthly-report/04-page.md. Everything the client sees says LeadMaker.
 */

export type ReportMode = "team" | "client"

type Props = {
  data: ReportData
  narrative: ReportNarrative
  hidden: SectionKey[]
  mode: ReportMode
  /** Team: a control per section (Hide / Show). */
  tools?: Partial<Record<SectionKey, ReactNode>>
  /** Team: replaces the summary text and lists (the editor). */
  summaryText?: ReactNode
  /** Team: replaces next month's plan text (the editor). */
  nextText?: ReactNode
}

const STATE_TAG: Record<Exclude<SectionState, "ok">, { label: string; tone: "neutral" | "warning" | "danger" }> = {
  no_data: { label: "Nothing this month", tone: "neutral" },
  not_connected: { label: "Not connected", tone: "warning" },
  not_tracked: { label: "Not tracked yet", tone: "neutral" },
  failed: { label: "Couldn't read", tone: "danger" },
}

export function ReportDocument({ data, narrative, hidden, mode, tools, summaryText, nextText }: Props) {
  const keys = visibleSections(data, hidden, mode)
  const numbered = keys.filter((k) => mode === "client" || !hidden.includes(k))
  const numberOf = (k: SectionKey) => numbered.indexOf(k) + 1

  return (
    <article className="@container flex flex-col gap-10">
      <Cover data={data} keys={numbered} />
      {keys.map((key) => {
        const isHidden = hidden.includes(key)
        const { state, note } = sectionState(data, key)
        return (
          <Section
            key={key}
            id={key}
            number={isHidden ? null : numberOf(key)}
            title={SECTION_TITLES[key]}
            tool={tools?.[key]}
            hiddenTag={mode === "team" && isHidden}
            stateTag={mode === "team" && state !== "ok" ? STATE_TAG[state] : null}
          >
            {mode === "team" && note && state !== "ok" && <TeamNote>{note}</TeamNote>}
            {mode === "team" && note && state === "ok" && <TeamNote tone="info">{note}</TeamNote>}
            <SectionBody
              k={key}
              data={data}
              narrative={narrative}
              mode={mode}
              summaryText={summaryText}
              nextText={nextText}
            />
          </Section>
        )
      })}
      <footer className="border-t pt-4 text-center text-xs text-muted-foreground">LeadMaker · Lead generation built for growth</footer>
    </article>
  )
}

function Cover({ data, keys }: { data: ReportData; keys: SectionKey[] }) {
  const c = data.client
  const place = [c.city, c.region].filter(Boolean).join(", ")
  const facts = [formatMonth(data.month, true), `Month ${c.monthNumber}`, place, `Prepared ${formatDate(data.madeAt)}`].filter(Boolean)
  return (
    <header className="flex flex-col gap-5 rounded-lg border bg-card p-6">
      <LeadMakerMark />
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-brand uppercase">Monthly SEO report</p>
        <h2 className="font-heading text-2xl font-semibold tracking-tight">{c.name}</h2>
        <p className="text-sm text-muted-foreground">{facts.join(" · ")}</p>
        {c.website && <p className="text-sm text-muted-foreground">{displayUrl(c.website)}</p>}
      </div>
      <nav aria-label="Report sections" className="flex flex-wrap gap-1.5">
        {keys.map((k, i) => (
          <a
            key={k}
            href={`#${k}`}
            className="rounded-sm border bg-background px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span> {SECTION_TITLES[k]}
          </a>
        ))}
      </nav>
    </header>
  )
}

function Section({
  id,
  number,
  title,
  tool,
  hiddenTag,
  stateTag,
  children,
}: {
  id: SectionKey
  number: number | null
  title: string
  tool?: ReactNode
  hiddenTag: boolean
  stateTag: { label: string; tone: "neutral" | "warning" | "danger" } | null
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("flex scroll-mt-20 flex-col gap-4", hiddenTag && "opacity-60")}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-heading text-sm font-semibold text-brand tabular-nums">
            {number ? String(number).padStart(2, "0") : "··"}
          </span>
          <h3 id={`${id}-title`} className="text-[15px] leading-[22px] font-semibold">
            {title}
          </h3>
          {hiddenTag && (
            <StatusTag tone="neutral" dot={false}>
              Hidden from the client
            </StatusTag>
          )}
          {stateTag && <StatusTag tone={stateTag.tone}>{stateTag.label}</StatusTag>}
        </div>
        {tool}
      </div>
      {children}
    </section>
  )
}

function TeamNote({ children, tone = "warning" }: { children: ReactNode; tone?: "warning" | "info" }) {
  return (
    <p className={cn("rounded-md px-3 py-2 text-[13px]", tone === "warning" ? "bg-warning-soft" : "bg-info-soft")}>
      <span className={cn("font-medium", tone === "warning" ? "text-warning" : "text-info")}>Team only: </span>
      {children}
    </p>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border bg-card px-4 py-5 text-sm text-muted-foreground">{children}</p>
}

function SectionBody({
  k,
  data,
  narrative,
  mode,
  summaryText,
  nextText,
}: {
  k: SectionKey
  data: ReportData
  narrative: ReportNarrative
  mode: ReportMode
  summaryText?: ReactNode
  nextText?: ReactNode
}) {
  if (k === "summary") return <Summary data={data} narrative={narrative} text={summaryText} />
  if (k === "next") return <Next data={data} narrative={narrative} text={nextText} mode={mode} />
  if (sectionState(data, k).state !== "ok") {
    return mode === "client" ? <Empty>{CLIENT_EMPTY[k]}</Empty> : <Empty>Not in the client&apos;s report while it has nothing to show.</Empty>
  }
  switch (k) {
    case "rankings":
      return <Rankings data={data} />
    case "gbp":
      return <Gbp data={data} />
    case "ai":
      return <Ai data={data} />
    case "traffic":
      return <Traffic data={data} />
    case "backlinks":
      return <Backlinks data={data} />
    case "content":
      return <Content data={data} />
    case "social":
      return <Social data={data} />
    case "reviews":
      return <Reviews data={data} />
    case "work":
      return <Work data={data} />
  }
}

/* ── 01 Summary ─────────────────────────────────────────────────────────── */

function Summary({ data, narrative, text }: { data: ReportData; narrative: ReportNarrative; text?: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      {text ?? <SummaryText narrative={narrative} />}
      <Tiles items={summaryFigures(data)} />
    </div>
  )
}

/** The summary paragraphs and the two short lists, as the client reads them. */
export function SummaryText({ narrative }: { narrative: ReportNarrative }) {
  return (
    <div className="flex flex-col gap-5">
      {narrative.summary ? (
        <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
          {narrative.summary.split(/\n{2,}/).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      ) : (
        <Empty>The summary isn&apos;t written yet.</Empty>
      )}
      {(narrative.went_well.length > 0 || narrative.watching.length > 0) && (
        <div className="grid gap-5 @2xl:grid-cols-2">
          {narrative.went_well.length > 0 && (
            <div className="flex flex-col gap-2">
              <Sub>What went well</Sub>
              <Points items={narrative.went_well} />
            </div>
          )}
          {narrative.watching.length > 0 && (
            <div className="flex flex-col gap-2">
              <Sub>What we&apos;re watching</Sub>
              <Points items={narrative.watching} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── 02 Website rankings ────────────────────────────────────────────────── */

function Rankings({ data }: { data: ReportData }) {
  const r = data.rankings
  const others = r.markets ?? []
  if (others.length === 0) return <RankingsBlockView block={r} month={data.month} />
  return (
    <div className="flex flex-col gap-8">
      {[{ ...r, place: r.place ?? "Home location" }, ...others].map((b, i) => (
        <div key={`${b.place}-${i}`} className="flex flex-col gap-4">
          <h3 className="text-base font-semibold">
            Website rankings · {b.place}
          </h3>
          <RankingsBlockView block={b} month={data.month} />
        </div>
      ))}
    </div>
  )
}

/** One search location: tiles, the band bars and the keyword table. */
function RankingsBlockView({ block: r, month }: { block: RankingsBlock; month: string }) {
  if (r.state !== "ok") {
    return <Empty>{r.state === "failed" ? "Couldn't read this location's rankings." : "No full ranking check this month."}</Empty>
  }
  const g = r.engines.google
  const bars = rankingBars(r, formatMonth(month))
  return (
    <div className="flex flex-col gap-5">
      <Tiles items={rankingFigures(r)} />
      {bars.length > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <Sub>Where the keywords rank</Sub>
          {bars.map((b) => (
            <BandBar key={b.label} label={b.label} bands={b.s.bands} total={b.s.keywords} />
          ))}
          <BandLegend />
          {(g?.end?.inLocalPack || g?.end?.inAiOverview) ? (
            <p className="text-xs text-muted-foreground">
              On Google: {plural(g.end.inLocalPack, "keyword")} with the business in the local pack, {plural(g.end.inAiOverview, "keyword")} with an AI Overview.
            </p>
          ) : null}
        </div>
      )}
      {keywordGroups(r.keywords).map((group, i) => (
        <div key={group.title} className="flex flex-col gap-2">
          <Sub aside={i === 0 && r.tracked > r.keywords.length ? `The ${r.keywords.length} most searched of ${r.tracked}` : group.note}>{group.title}</Sub>
          <Table
            caption={group.title}
            rows={group.rows}
            rowKey={(row) => row.keyword}
            columns={[
              { key: "kw", label: "Keyword", cell: (row) => row.keyword },
              { key: "vol", label: "Searches a month", align: "right", className: "hidden @2xl:table-cell", cell: (row) => fmt(row.volume) },
              { key: "start", label: "Google, start", align: "right", className: "hidden @xl:table-cell", cell: (row) => pos(row.googleStart) },
              { key: "end", label: "Google, end", align: "right", cell: (row) => pos(row.googleEnd) },
              {
                key: "chg",
                label: "Change",
                align: "right",
                cell: (row) =>
                  row.googleStart && row.googleEnd ? <Change now={row.googleEnd} before={row.googleStart} better="down" /> : row.googleEnd && !row.googleStart ? <span className="text-success">New</span> : null,
              },
              { key: "bing", label: "Bing", align: "right", className: "hidden @3xl:table-cell", cell: (row) => pos(row.bing) },
              { key: "maps", label: "Maps", align: "right", className: "hidden @3xl:table-cell", cell: (row) => pos(row.maps) },
            ]}
          />
        </div>
      ))}
    </div>
  )
}

/* ── 03 Google Business Profile ─────────────────────────────────────────── */

function Gbp({ data }: { data: ReportData }) {
  const s = data.gbp
  return (
    <div className="flex flex-col gap-5">
      {s.profile && <p className="text-sm text-muted-foreground">{s.profile}</p>}
      <Tiles items={gbpFigures(data)} />
      <div className="grid gap-5 @3xl:grid-cols-2">
        {s.weekly.length > 0 && (
          <div className="rounded-lg border bg-card p-4">
            <WeekBars label="Calls each week" rows={s.weekly.map((w) => ({ week: w.week, value: w.calls }))} />
          </div>
        )}
        {s.mapPack.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub>In the map pack at the end of the month</Sub>
            <Table
              caption="Map pack keywords"
              rows={s.mapPack}
              rowKey={(r) => r.keyword}
              columns={[
                { key: "kw", label: "Keyword", cell: (r) => r.keyword },
                { key: "pos", label: "Position", align: "right", cell: (r) => pos(r.position) },
              ]}
            />
          </div>
        )}
      </div>
      {s.searchTerms.length > 0 && (
        <div className="flex flex-col gap-2">
          <Sub>What people searched to find the business</Sub>
          <Table
            caption="Search terms"
            rows={s.searchTerms}
            rowKey={(r) => r.term}
            columns={[
              { key: "term", label: "Search", cell: (r) => r.term },
              { key: "imp", label: "Times shown", align: "right", cell: (r) => (r.impressions === null ? "A few" : fmt(r.impressions)) },
            ]}
          />
        </div>
      )}
    </div>
  )
}

/* ── 04 AI answers ──────────────────────────────────────────────────────── */

function Ai({ data }: { data: ReportData }) {
  const s = data.ai
  return (
    <div className="flex flex-col gap-5">
      <Tiles items={aiFigures(data)} />
      <div className="grid gap-5 @3xl:grid-cols-2">
        {s.byModel.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub>By AI tool</Sub>
            <Table
              caption="Visibility by AI tool"
              rows={s.byModel}
              rowKey={(r) => r.model}
              columns={[
                { key: "tool", label: "AI tool", cell: (r) => r.label },
                { key: "vis", label: "Seen in", align: "right", cell: (r) => pct(r.visibility) },
                { key: "chg", label: "Change", align: "right", cell: (r) => <Change now={r.visibility} before={r.prev} unit=" pts" /> },
              ]}
            />
          </div>
        )}
        {s.sources.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub>Sites the AI tools cite most</Sub>
            <Table
              caption="Cited sites"
              rows={s.sources}
              rowKey={(r) => r.domain}
              columns={[
                { key: "site", label: "Site", cell: (r) => (r.isOwn ? <span className="font-medium">{r.domain} (your site)</span> : r.domain) },
                { key: "pct", label: "Cited in", align: "right", cell: (r) => pct(r.citedPct) },
              ]}
            />
          </div>
        )}
      </div>
      {s.questions.length > 0 && (
        <div className="flex flex-col gap-2">
          <Sub>Questions we ask the AI tools</Sub>
          <Table
            caption="Questions"
            rows={s.questions}
            rowKey={(r, i) => `${i}-${r.text}`}
            columns={[
              { key: "q", label: "Question", cell: (r) => r.text },
              { key: "n", label: "Answers", align: "right", className: "hidden @xl:table-cell", cell: (r) => fmt(r.answers) },
              { key: "vis", label: "Seen in", align: "right", cell: (r) => pct(r.visibility) },
            ]}
          />
        </div>
      )}
      {s.fixes.length > 0 && (
        <div className="flex flex-col gap-2">
          <Sub>Improvements made this month</Sub>
          <Points items={s.fixes.map((f) => `${dayLabel(f.doneOn)}: ${f.title}`)} />
        </div>
      )}
    </div>
  )
}

/* ── 05 Traffic and leads ───────────────────────────────────────────────── */

function Traffic({ data }: { data: ReportData }) {
  const s = data.traffic
  return (
    <div className="flex flex-col gap-5">
      {s.site && <p className="text-sm text-muted-foreground">Google Search Console for {siteLabel(s.site)}</p>}
      <Tiles items={trafficFigures(data)} />
      {s.weekly.length > 0 && (
        <div className="rounded-lg border bg-card p-4">
          <WeekBars label="Clicks from Google each week" rows={s.weekly.map((w) => ({ week: w.week, value: w.clicks }))} />
        </div>
      )}
      <div className="grid gap-5 @3xl:grid-cols-2">
        {s.pages.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub>Top pages</Sub>
            <Table
              caption="Top pages"
              rows={s.pages.slice(0, 10)}
              rowKey={(r) => r.url}
              columns={[
                { key: "url", label: "Page", cell: (r) => <span className="break-all">{displayUrl(r.url)}</span> },
                { key: "clicks", label: "Clicks", align: "right", cell: (r) => fmt(r.clicks) },
              ]}
            />
          </div>
        )}
        {s.queries.length > 0 && (
          <div className="flex flex-col gap-2">
            <Sub>Top searches</Sub>
            <Table
              caption="Top searches"
              rows={s.queries.slice(0, 10)}
              rowKey={(r) => r.query}
              columns={[
                { key: "q", label: "Search", cell: (r) => r.query },
                { key: "clicks", label: "Clicks", align: "right", cell: (r) => fmt(r.clicks) },
                { key: "pos", label: "Position", align: "right", className: "hidden @xl:table-cell", cell: (r) => pos(r.position) },
              ]}
            />
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Website visits and form leads will be added once Google Analytics is connected.</p>
    </div>
  )
}

/* ── 06 Backlinks ───────────────────────────────────────────────────────── */

function Backlinks({ data }: { data: ReportData }) {
  const s = data.backlinks
  return (
    <div className="flex flex-col gap-5">
      <Tiles items={backlinkFigures(data)} />
      {s.weekly && (
        <>
          <Sub>Weekly links by type</Sub>
          <Table
            caption="Weekly links by type"
            rows={s.weekly.byType}
            rowKey={(r) => r.label}
            columns={[
              { key: "type", label: "Type", cell: (r) => r.label },
              { key: "count", label: "Links", align: "right", cell: (r) => r.count },
            ]}
          />
          <Sub>Best new weekly links</Sub>
          <Table
            caption="Best new weekly links"
            rows={s.weekly.best}
            rowKey={(r, i) => `${i}-${r.url}`}
            columns={[
              {
                key: "site",
                label: "Site",
                cell: (r) => (
                  <a href={r.url} target="_blank" rel="noreferrer" className="text-brand hover:underline">
                    {r.site}
                  </a>
                ),
              },
              { key: "type", label: "Type", cell: (r) => r.type },
              { key: "kind", label: "Link", className: "hidden @xl:table-cell", cell: (r) => r.kind ?? "–" },
              { key: "date", label: "Date", align: "right", cell: (r) => dayLabel(r.date) },
            ]}
          />
          {s.rows.length > 0 && <Sub>One-time links</Sub>}
        </>
      )}
      {s.rows.length > 0 && (
        <Table
          caption="Backlinks this month"
          rows={s.rows}
          rowKey={(r, i) => `${i}-${r.site}`}
          columns={[
            { key: "site", label: "Site", cell: (r) => r.site },
            { key: "kind", label: "Link", className: "hidden @xl:table-cell", cell: (r) => r.kind ?? "–" },
            { key: "status", label: "Status", cell: (r) => <StatusTag tone={r.status === "Live" ? "success" : "warning"}>{r.status}</StatusTag> },
            { key: "date", label: "Date", align: "right", cell: (r) => (r.date ? dayLabel(r.date) : "–") },
          ]}
        />
      )}
    </div>
  )
}

/* ── 07 Content ─────────────────────────────────────────────────────────── */

function Content({ data }: { data: ReportData }) {
  const s = data.content
  return (
    <Table
      caption="Articles published"
      rows={s.articles}
      rowKey={(r, i) => `${i}-${r.title}`}
      columns={[
        {
          key: "title",
          label: "Article",
          cell: (r) => (
            <span className="flex flex-col">
              <span>{r.title}</span>
              {r.url && <span className="text-xs break-all text-muted-foreground">{displayUrl(r.url)}</span>}
            </span>
          ),
        },
        { key: "date", label: "Published", align: "right", className: "hidden @xl:table-cell", cell: (r) => (r.publishedOn ? dayLabel(r.publishedOn) : "–") },
        { key: "kw", label: "Keyword", className: "hidden @2xl:table-cell", cell: (r) => r.keyword ?? "–" },
        { key: "pos", label: "Google position", align: "right", cell: (r) => pos(r.position) },
        { key: "clicks", label: "Clicks", align: "right", className: "hidden @xl:table-cell", cell: (r) => fmt(r.clicks) },
      ]}
    />
  )
}

/* ── 08 Social and Google posts ─────────────────────────────────────────── */

function Social({ data }: { data: ReportData }) {
  const s = data.social
  return (
    <div className="flex flex-col gap-3">
      <Tiles items={s.channels.map((c) => ({ key: c.platform, label: c.label, value: fmt(c.posts), note: c.posts === 1 ? "post" : "posts" }))} />
      <p className="text-xs text-muted-foreground">Reach and engagement per post will be added later.</p>
    </div>
  )
}

/* ── 09 Reviews ─────────────────────────────────────────────────────────── */

function Reviews({ data }: { data: ReportData }) {
  return <Tiles items={reviewFigures(data)} />
}

/* ── 10 Work completed ──────────────────────────────────────────────────── */

function Work({ data }: { data: ReportData }) {
  const s = data.work
  return (
    <div className="flex flex-col gap-5">
      {s.progress.length > 0 && (
        <ul className="grid gap-px overflow-hidden rounded-lg border bg-border @xl:grid-cols-2">
          {s.progress.map((p) => {
            const share = p.target ? Math.min(100, Math.round((100 * p.done) / p.target)) : 0
            return (
              <li key={p.kind} className="flex flex-col gap-2 bg-card px-4 py-3">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>{p.label}</span>
                  <span className="tabular-nums">
                    {fmt(p.done)} <span className="text-muted-foreground">of {fmt(p.target)}</span>
                  </span>
                </div>
                <div role="img" aria-label={`${p.label}: ${p.done} of ${p.target}`} className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-chart-1" style={{ width: `${share}%` }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {s.items.length > 0 && (
        <Table
          caption="Work completed"
          rows={s.items}
          rowKey={(r, i) => `${i}-${r.date}`}
          columns={[
            { key: "date", label: "Date", className: "w-20 whitespace-nowrap tabular-nums", cell: (r) => dayLabel(r.date) },
            { key: "area", label: "Area", className: "hidden w-32 @xl:table-cell", cell: (r) => r.area },
            { key: "work", label: "Work", cell: (r) => r.work },
          ]}
        />
      )}
    </div>
  )
}

/* ── 11 Next month ──────────────────────────────────────────────────────── */

function Next({ data, narrative, text, mode }: { data: ReportData; narrative: ReportNarrative; text?: ReactNode; mode: ReportMode }) {
  const s = data.next
  return (
    <div className="flex flex-col gap-5">
      {text ?? <NextPlan narrative={narrative} mode={mode} />}
      {s.state === "ok" && s.targets.length > 0 && (
        <div className="flex flex-col gap-2">
          <Sub>Planned for {s.month}</Sub>
          <Tiles items={s.targets.map((t) => ({ key: t.label, label: t.label, value: fmt(t.target) }))} />
        </div>
      )}
    </div>
  )
}

/** Next month's plan, one card per area. */
export function NextPlan({ narrative, mode }: { narrative: ReportNarrative; mode: ReportMode }) {
  if (!narrative.next_month.length) {
    return <Empty>{mode === "team" ? "Next month's plan isn't written yet." : CLIENT_EMPTY.next}</Empty>
  }
  return (
    <ul className="grid gap-px overflow-hidden rounded-lg border bg-border @2xl:grid-cols-2">
      {narrative.next_month.map((a, i) => (
        <li key={i} className="flex flex-col gap-1 bg-card px-4 py-3 last:odd:col-span-full">
          <span className="text-sm font-medium">{a.area}</span>
          <span className="text-sm text-muted-foreground">{a.text}</span>
        </li>
      ))}
    </ul>
  )
}
