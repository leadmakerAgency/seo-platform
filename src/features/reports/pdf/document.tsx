import "server-only"

import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import type { ReactNode } from "react"

import { formatMonth } from "@/lib/dates"
import { formatDate } from "@/lib/format"
import {
  aiFigures,
  backlinkFigures,
  BANDS,
  CLIENT_EMPTY,
  dayLabel,
  fmt,
  gbpFigures,
  pct,
  plural,
  pos,
  rankingBars,
  rankingFigures,
  reviewFigures,
  sectionState,
  siteLabel,
  summaryFigures,
  trafficFigures,
  keywordGroups,
  visibleSections,
  type Delta,
  type Figure,
} from "../figures"
import { SECTION_TITLES, type Bands, type RankingsBlock, type ReportData, type ReportNarrative, type SectionKey } from "../types"
import { BAND_OPACITY, C, logo } from "./theme"

/**
 * The report as a PDF (docs/plans/monthly-report/06-pdf.md): a cover, then the sections the
 * client sees, in the same order and with the same figures as the web view. LeadMaker only.
 */

/** Shared with the weekly report (../weekly/pdf.tsx), like Watermark and Table below. */
export const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 56, paddingHorizontal: 44, fontFamily: "Plex", fontSize: 9.5, color: C.ink, lineHeight: 1.4 },
  cover: { padding: 56, fontFamily: "Plex", fontSize: 10, color: C.ink },
  eyebrow: { fontSize: 8.5, fontWeight: 600, color: C.brand, letterSpacing: 1.2, textTransform: "uppercase" },
  h1: { fontFamily: "Grotesk", fontWeight: 700, fontSize: 30, lineHeight: 1.15, marginTop: 6 },
  muted: { color: C.muted },
  sectionHead: { flexDirection: "row", alignItems: "baseline", gap: 8, borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 5, marginBottom: 10 },
  num: { fontFamily: "Grotesk", fontWeight: 700, fontSize: 10, color: C.brand },
  h2: { fontFamily: "Grotesk", fontWeight: 600, fontSize: 14 },
  h3: { fontWeight: 600, fontSize: 10, marginBottom: 5 },
  section: { marginBottom: 22 },
  block: { marginTop: 12 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tile: { borderWidth: 1, borderColor: C.border, borderRadius: 4, paddingVertical: 7, paddingHorizontal: 9 },
  tileLabel: { fontSize: 8, color: C.muted },
  tileValue: { fontFamily: "Grotesk", fontWeight: 600, fontSize: 16, lineHeight: 1.2, marginTop: 3 },
  tileNote: { fontSize: 7.5, color: C.muted, marginTop: 3 },
  table: { borderWidth: 1, borderColor: C.border, borderRadius: 4 },
  tr: { flexDirection: "row", borderTopWidth: 1, borderTopColor: C.border },
  th: { flexDirection: "row", backgroundColor: C.panel },
  cell: { paddingVertical: 4, paddingHorizontal: 6 },
  thText: { fontSize: 7.5, color: C.muted, fontWeight: 500 },
  empty: { borderWidth: 1, borderColor: C.border, borderRadius: 4, padding: 10, color: C.muted },
  // Letter is 792pt tall; dynamic (page number) text ignores `bottom`, so both sit from the top.
  footLeft: { position: "absolute", top: 758, left: 44, fontSize: 7.5, color: C.muted },
  footRight: { position: "absolute", top: 758, left: 300, right: 44, fontSize: 7.5, color: C.muted, textAlign: "right" },
  watermark: { position: "absolute", top: 330, left: 0, right: 0, textAlign: "center", fontFamily: "Grotesk", fontWeight: 700, fontSize: 120, color: C.brand, opacity: 0.07, transform: "rotate(-30deg)" },
})

type Props = { data: ReportData; narrative: ReportNarrative; hidden: SectionKey[]; draft: boolean }

export function ReportPdf({ data, narrative, hidden, draft }: Props) {
  const keys = visibleSections(data, hidden, "client")
  const c = data.client
  const month = formatMonth(data.month, true)
  return (
    <Document title={`${c.name} · ${month} SEO report`} author="LeadMaker" creator="LeadMaker" producer="LeadMaker" language="en-US">
      <Page size="LETTER" style={s.cover}>
        {draft && <Watermark />}
        <Text style={[s.footLeft, { left: 56 }]} fixed>
          LeadMaker · Lead generation built for growth
        </Text>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf images have no alt text */}
        <Image src={logo()} style={{ width: 150 }} />
        <View style={{ marginTop: 150 }}>
          <Text style={s.eyebrow}>Monthly SEO report</Text>
          <Text style={s.h1}>{c.name}</Text>
          <Text style={[s.muted, { marginTop: 8, fontSize: 11 }]}>
            {[month, `Month ${c.monthNumber}`, [c.city, c.region].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
          </Text>
          {c.website && <Text style={[s.muted, { marginTop: 2 }]}>{siteLabel(c.website)}</Text>}
          <Text style={[s.muted, { marginTop: 2 }]}>Prepared {formatDate(data.madeAt)}</Text>
        </View>
        <View style={{ marginTop: 56, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 14 }}>
          <Text style={[s.h3, { marginBottom: 8 }]}>In this report</Text>
          {keys.map((k, i) => (
            <View key={k} style={{ flexDirection: "row", gap: 10, marginBottom: 4 }}>
              <Text style={[s.num, { width: 18 }]}>{String(i + 1).padStart(2, "0")}</Text>
              <Text>{SECTION_TITLES[k]}</Text>
            </View>
          ))}
        </View>
        {c.manager && (
          <Text style={[s.muted, { position: "absolute", bottom: 56, left: 56, right: 56 }]}>
            Your account manager: {c.manager.name ? `${c.manager.name} · ${c.manager.email}` : c.manager.email}
          </Text>
        )}
      </Page>

      <Page size="LETTER" style={s.page} wrap>
        {draft && <Watermark />}
        <Text style={s.footLeft} fixed>
          LeadMaker · Lead generation built for growth
        </Text>
        <Text style={s.footRight} fixed render={({ pageNumber, totalPages }) => `${c.name} · ${month} · Page ${pageNumber} of ${totalPages}`} />
        {keys.map((k, i) => (
          <View key={k} style={s.section}>
            <View style={s.sectionHead} minPresenceAhead={90} wrap={false}>
              <Text style={s.num}>{String(i + 1).padStart(2, "0")}</Text>
              <Text style={s.h2}>{SECTION_TITLES[k]}</Text>
            </View>
            <Body k={k} data={data} narrative={narrative} />
          </View>
        ))}
      </Page>
    </Document>
  )
}

export function Watermark() {
  return (
    <Text style={s.watermark} fixed>
      DRAFT
    </Text>
  )
}

function Body({ k, data, narrative }: { k: SectionKey; data: ReportData; narrative: ReportNarrative }) {
  if (k === "summary") return <Summary data={data} narrative={narrative} />
  if (k === "next") return <Next data={data} narrative={narrative} />
  if (sectionState(data, k).state !== "ok") return <Text style={s.empty}>{CLIENT_EMPTY[k]}</Text>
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
      return (
        <View>
          <Tiles items={data.social.channels.map((ch) => ({ key: ch.platform, label: ch.label, value: fmt(ch.posts), note: ch.posts === 1 ? "post" : "posts" }))} />
          <Text style={[s.muted, s.block, { fontSize: 8 }]}>Reach and engagement per post will be added later.</Text>
        </View>
      )
    case "reviews":
      return <Tiles items={reviewFigures(data)} />
    case "work":
      return <Work data={data} />
  }
}

/* ── Building blocks ───────────────────────────────────────────────────── */

function DeltaLine({ delta }: { delta: Delta }) {
  const color = delta.good === null ? C.muted : delta.good ? C.success : C.danger
  const arrow = delta.up === null ? "" : delta.up ? "↑ " : "↓ "
  return <Text style={[s.tileNote, { color }]}>{arrow + delta.text}</Text>
}

function Tiles({ items, perRow = 4 }: { items: Figure[]; perRow?: number }) {
  if (!items.length) return null
  const cols = items.length === 3 || items.length === 6 ? 3 : Math.min(perRow, items.length)
  const width = `${(100 - (cols - 1) * 1.4) / cols}%`
  return (
    <View style={s.tiles}>
      {items.map((t) => (
        <View key={t.key} style={[s.tile, { width }]} wrap={false}>
          <Text style={s.tileLabel}>{t.label}</Text>
          <Text style={s.tileValue}>{t.value}</Text>
          {t.delta ? <DeltaLine delta={t.delta} /> : t.note ? <Text style={s.tileNote}>{t.note}</Text> : null}
        </View>
      ))}
    </View>
  )
}

type Col<T> = {
  label: string
  flex: number
  right?: boolean
  cell: (row: T) => string
  /** Makes the cell a link. */
  href?: (row: T) => string
  /** Small text under it. */
  sub?: (row: T) => string | null
}

/** Web addresses wrap after / . - ? = & or _ without a hyphen: an added one reads as part of the link. */
export const breakLinks = (word: string) =>
  /[./]/.test(word)
    ? (word.match(/[^/.?=&_-]{1,24}[/.?=&_-]*|[/.?=&_-]+/g) ?? [word]).map((string) => ({ string, hyphen: null }))
    : [word]

export function Table<T>({ title, cols, rows }: { title?: string; cols: Col<T>[]; rows: T[] }) {
  if (!rows.length) return null
  return (
    <View style={s.block}>
      {title && (
        <Text style={s.h3} minPresenceAhead={70}>
          {title}
        </Text>
      )}
      <View style={s.table}>
        <View style={s.th} fixed>
          {cols.map((c) => (
            <Text key={c.label} style={[s.cell, s.thText, { flex: c.flex, textAlign: c.right ? "right" : "left" }]}>
              {c.label}
            </Text>
          ))}
        </View>
        {rows.map((r, i) => (
          <View key={i} style={s.tr} wrap={false}>
            {cols.map((c) =>
              c.href ? (
                <View key={c.label} style={[s.cell, { flex: c.flex }]}>
                  <Link src={c.href(r)} style={{ textDecoration: "none" }}>
                    <Text hyphenationCallback={breakLinks} style={{ color: C.brand }}>
                      {c.cell(r)}
                    </Text>
                  </Link>
                  {c.sub?.(r) && <Text style={[s.muted, { fontSize: 7.5 }]}>{c.sub(r)}</Text>}
                </View>
              ) : (
                <Text
                  key={c.label}
                  hyphenationCallback={breakLinks}
                  style={[s.cell, { flex: c.flex, textAlign: c.right ? "right" : "left" }]}
                >
                  {c.cell(r)}
                </Text>
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  )
}

function Points({ title, items, grow = false }: { title: string; items: string[]; grow?: boolean }) {
  if (!items.length) return null
  return (
    <View style={grow ? { flex: 1 } : {}}>
      <Text style={s.h3}>{title}</Text>
      {items.map((t, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 6, marginBottom: 3 }} wrap={false}>
          <Text style={{ color: C.brand }}>•</Text>
          <Text style={{ flex: 1 }}>{t}</Text>
        </View>
      ))}
    </View>
  )
}

function BandBar({ label, bands, total }: { label: string; bands: Bands; total: number }) {
  return (
    <View style={{ marginBottom: 8 }} wrap={false}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 3 }}>
        <Text style={[s.muted, { fontSize: 8.5 }]}>{label}</Text>
        <Text style={{ fontSize: 8.5 }}>{fmt(bands.top3 + bands.top10)} in the top 10</Text>
      </View>
      <View style={{ flexDirection: "row", height: 9, borderRadius: 3, overflow: "hidden", backgroundColor: C.panel }}>
        {total > 0 &&
          BANDS.filter((b) => bands[b.key] > 0 && b.key !== "notRanked").map((b) => (
            <View
              key={b.key}
              style={{ width: `${(100 * bands[b.key]) / total}%`, backgroundColor: C.chart, opacity: BAND_OPACITY[b.key], marginRight: 1 }}
            />
          ))}
      </View>
    </View>
  )
}

function BandLegend() {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 2 }}>
      {BANDS.map((b) => (
        <View key={b.key} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <View style={{ width: 7, height: 7, borderRadius: 1.5, backgroundColor: b.key === "notRanked" ? C.panel : C.chart, opacity: b.key === "notRanked" ? 1 : BAND_OPACITY[b.key], borderWidth: b.key === "notRanked" ? 0.5 : 0, borderColor: C.border }} />
          <Text style={[s.muted, { fontSize: 7.5 }]}>{b.label}</Text>
        </View>
      ))}
    </View>
  )
}

function WeekBars({ title, rows }: { title: string; rows: { week: string; value: number }[] }) {
  if (!rows.length) return null
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <View style={s.block} wrap={false}>
      <Text style={s.h3}>{title}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 80, gap: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
        {rows.map((r) => (
          <View key={r.week} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
            <Text style={{ fontSize: 7.5, marginBottom: 2 }}>{fmt(r.value)}</Text>
            <View style={{ width: "100%", height: `${Math.max(r.value > 0 ? 3 : 0, (78 * r.value) / max)}%`, backgroundColor: C.chart, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 3 }}>
        {rows.map((r) => (
          <Text key={r.week} style={[s.muted, { flex: 1, textAlign: "center", fontSize: 7.5 }]}>
            {dayLabel(r.week)}
          </Text>
        ))}
      </View>
    </View>
  )
}

function Two({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", gap: 16, marginTop: 12 }}>{children}</View>
}

/* ── Sections ──────────────────────────────────────────────────────────── */

function Summary({ data, narrative }: { data: ReportData; narrative: ReportNarrative }) {
  return (
    <View>
      {narrative.summary.split(/\n{2,}/).map((p, i) => (
        <Text key={i} style={{ fontSize: 10.5, lineHeight: 1.5, marginBottom: 6 }}>
          {p}
        </Text>
      ))}
      <View style={s.block}>
        <Tiles items={summaryFigures(data)} />
      </View>
      {(narrative.went_well.length > 0 || narrative.watching.length > 0) && (
        <Two>
          <Points grow title="What went well" items={narrative.went_well} />
          <Points grow title="What we're watching" items={narrative.watching} />
        </Two>
      )}
    </View>
  )
}

function Rankings({ data }: { data: ReportData }) {
  const r = data.rankings
  const others = r.markets ?? []
  if (others.length === 0) return <RankingsBlockView block={r} month={data.month} />
  return (
    <View>
      {[{ ...r, place: r.place ?? "Home location" }, ...others].map((b, i) => (
        <View key={`${b.place}-${i}`} style={i > 0 ? { marginTop: 18 } : undefined}>
          <Text style={[s.h3, { fontSize: 11 }]} minPresenceAhead={120}>
            Website rankings · {b.place}
          </Text>
          <RankingsBlockView block={b} month={data.month} />
        </View>
      ))}
    </View>
  )
}

/** One search location: tiles, the band bars and the keyword table. */
function RankingsBlockView({ block: r, month }: { block: RankingsBlock; month: string }) {
  if (r.state !== "ok") {
    return (
      <Text style={s.empty}>
        {r.state === "failed" ? "Couldn't read this location's rankings." : "No full ranking check this month."}
      </Text>
    )
  }
  const g = r.engines.google?.end
  const bars = rankingBars(r, formatMonth(month))
  return (
    <View>
      <Tiles items={rankingFigures(r)} />
      {bars.length > 0 && (
        <View style={[s.block, s.table, { padding: 10 }]} wrap={false}>
          <Text style={s.h3}>Where the keywords rank</Text>
          {bars.map((b) => (
            <BandBar key={b.label} label={b.label} bands={b.s.bands} total={b.s.keywords} />
          ))}
          <BandLegend />
          {g && (g.inLocalPack > 0 || g.inAiOverview > 0) && (
            <Text style={[s.muted, { fontSize: 8, marginTop: 6 }]}>
              On Google: {plural(g.inLocalPack, "keyword")} with the business in the local pack, {plural(g.inAiOverview, "keyword")} with an AI Overview.
            </Text>
          )}
        </View>
      )}
      {keywordGroups(r.keywords).map((group, i) => (
      <Table
        key={group.title}
        title={i === 0 && r.tracked > r.keywords.length ? `${group.title} (the ${r.keywords.length} most searched of ${r.tracked})` : group.title}
        rows={group.rows}
        cols={[
          { label: "Keyword", flex: 4, cell: (k) => k.keyword },
          { label: "Searches a month", flex: 1.6, right: true, cell: (k) => fmt(k.volume) },
          { label: "Google, start", flex: 1.3, right: true, cell: (k) => pos(k.googleStart) },
          { label: "Google, end", flex: 1.3, right: true, cell: (k) => pos(k.googleEnd) },
          { label: "Bing", flex: 1, right: true, cell: (k) => pos(k.bing) },
          { label: "Maps", flex: 1, right: true, cell: (k) => pos(k.maps) },
        ]}
      />
      ))}
    </View>
  )
}

function Gbp({ data }: { data: ReportData }) {
  const g = data.gbp
  return (
    <View>
      {g.profile && <Text style={[s.muted, { marginBottom: 6 }]}>{g.profile}</Text>}
      <Tiles items={gbpFigures(data)} />
      <WeekBars title="Calls each week" rows={g.weekly.map((w) => ({ week: w.week, value: w.calls }))} />
      <Table
        title="In the map pack at the end of the month"
        rows={g.mapPack}
        cols={[
          { label: "Keyword", flex: 5, cell: (r) => r.keyword },
          { label: "Position", flex: 1, right: true, cell: (r) => pos(r.position) },
        ]}
      />
      <Table
        title="What people searched to find the business"
        rows={g.searchTerms}
        cols={[
          { label: "Search", flex: 5, cell: (r) => r.term },
          { label: "Times shown", flex: 1.4, right: true, cell: (r) => (r.impressions === null ? "A few" : fmt(r.impressions)) },
        ]}
      />
    </View>
  )
}

function Ai({ data }: { data: ReportData }) {
  const a = data.ai
  return (
    <View>
      <Tiles items={aiFigures(data)} />
      <Table
        title="By AI tool"
        rows={a.byModel}
        cols={[
          { label: "AI tool", flex: 3, cell: (r) => r.label },
          { label: "Seen in", flex: 1, right: true, cell: (r) => pct(r.visibility) },
          { label: "Last month", flex: 1, right: true, cell: (r) => pct(r.prev) },
        ]}
      />
      <Table
        title="Questions we ask the AI tools"
        rows={a.questions}
        cols={[
          { label: "Question", flex: 6, cell: (r) => r.text },
          { label: "Answers", flex: 1, right: true, cell: (r) => fmt(r.answers) },
          { label: "Seen in", flex: 1, right: true, cell: (r) => pct(r.visibility) },
        ]}
      />
      <Table
        title="Sites the AI tools cite most"
        rows={a.sources}
        cols={[
          { label: "Site", flex: 5, cell: (r) => (r.isOwn ? `${r.domain} (your site)` : r.domain) },
          { label: "Cited in", flex: 1, right: true, cell: (r) => pct(r.citedPct) },
        ]}
      />
      {a.fixes.length > 0 && (
        <View style={s.block}>
          <Points title="Improvements made this month" items={a.fixes.map((f) => `${dayLabel(f.doneOn)}: ${f.title}`)} />
        </View>
      )}
    </View>
  )
}

function Traffic({ data }: { data: ReportData }) {
  const t = data.traffic
  return (
    <View>
      {t.site && <Text style={[s.muted, { marginBottom: 6 }]}>Google Search Console for {siteLabel(t.site)}</Text>}
      <Tiles items={trafficFigures(data)} />
      <WeekBars title="Clicks from Google each week" rows={t.weekly.map((w) => ({ week: w.week, value: w.clicks }))} />
      <Table
        title="Top pages"
        rows={t.pages.slice(0, 10)}
        cols={[
          { label: "Page", flex: 5, cell: (r) => siteLabel(r.url) },
          { label: "Clicks", flex: 1, right: true, cell: (r) => fmt(r.clicks) },
        ]}
      />
      <Table
        title="Top searches"
        rows={t.queries.slice(0, 10)}
        cols={[
          { label: "Search", flex: 5, cell: (r) => r.query },
          { label: "Clicks", flex: 1, right: true, cell: (r) => fmt(r.clicks) },
          { label: "Position", flex: 1, right: true, cell: (r) => pos(r.position) },
        ]}
      />
      <Text style={[s.muted, s.block, { fontSize: 8 }]}>Website visits and form leads will be added once Google Analytics is connected.</Text>
    </View>
  )
}

function Backlinks({ data }: { data: ReportData }) {
  const { weekly } = data.backlinks
  return (
    <View>
      <Tiles items={backlinkFigures(data)} />
      {weekly && (
        <>
          <Table
            title="Weekly links by type"
            rows={weekly.byType}
            cols={[
              { label: "Type", flex: 4, cell: (r) => r.label },
              { label: "Links", flex: 1, right: true, cell: (r) => fmt(r.count) },
            ]}
          />
          <Table
            title="Best new weekly links"
            rows={weekly.best}
            cols={[
              { label: "Site", flex: 3, cell: (r) => r.site, href: (r) => r.url },
              { label: "Type", flex: 2, cell: (r) => r.type },
              { label: "Link", flex: 1.4, cell: (r) => r.kind ?? "–" },
              { label: "Date", flex: 1, right: true, cell: (r) => dayLabel(r.date) },
            ]}
          />
        </>
      )}
      <Table
        title={weekly ? "One-time links" : "Backlinks this month"}
        rows={data.backlinks.rows}
        cols={[
          { label: "Site", flex: 4, cell: (r) => r.site },
          { label: "Link", flex: 1.4, cell: (r) => r.kind ?? "–" },
          { label: "Status", flex: 1.2, cell: (r) => r.status },
          { label: "Date", flex: 1, right: true, cell: (r) => (r.date ? dayLabel(r.date) : "–") },
        ]}
      />
    </View>
  )
}

function Content({ data }: { data: ReportData }) {
  return (
    <Table
      rows={data.content.articles}
      cols={[
        { label: "Article", flex: 5, cell: (r) => r.title },
        { label: "Published", flex: 1.3, right: true, cell: (r) => (r.publishedOn ? dayLabel(r.publishedOn) : "–") },
        { label: "Keyword", flex: 2.4, cell: (r) => r.keyword ?? "–" },
        { label: "Position", flex: 1.1, right: true, cell: (r) => pos(r.position) },
        { label: "Clicks", flex: 1, right: true, cell: (r) => fmt(r.clicks) },
      ]}
    />
  )
}

function Work({ data }: { data: ReportData }) {
  const w = data.work
  return (
    <View>
      {w.progress.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {w.progress.map((p) => {
            const share = p.target ? Math.min(100, Math.round((100 * p.done) / p.target)) : 0
            return (
              <View key={p.kind} style={[s.tile, { width: "49.2%" }]} wrap={false}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text>{p.label}</Text>
                  <Text>
                    {fmt(p.done)} <Text style={s.muted}>of {fmt(p.target)}</Text>
                  </Text>
                </View>
                <View style={{ height: 4, backgroundColor: C.panel, borderRadius: 2, marginTop: 5 }}>
                  <View style={{ width: `${share}%`, height: 4, backgroundColor: C.chart, borderRadius: 2 }} />
                </View>
              </View>
            )
          })}
        </View>
      )}
      <Table
        title="What we did"
        rows={w.items}
        cols={[
          { label: "Date", flex: 1, cell: (r) => dayLabel(r.date) },
          { label: "Area", flex: 1.6, cell: (r) => r.area },
          { label: "Work", flex: 6, cell: (r) => r.work },
        ]}
      />
    </View>
  )
}

function Next({ data, narrative }: { data: ReportData; narrative: ReportNarrative }) {
  const n = data.next
  return (
    <View>
      {narrative.next_month.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {narrative.next_month.map((a, i) => (
            <View key={i} style={[s.tile, { width: "49.2%" }]} wrap={false}>
              <Text style={{ fontWeight: 600 }}>{a.area}</Text>
              <Text style={[s.muted, { marginTop: 2 }]}>{a.text}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={s.empty}>{CLIENT_EMPTY.next}</Text>
      )}
      {n.state === "ok" && n.targets.length > 0 && (
        <View style={s.block} wrap={false}>
          <Text style={s.h3}>Planned for {n.month}</Text>
          <Tiles items={n.targets.map((t) => ({ key: t.label, label: t.label, value: fmt(t.target) }))} />
        </View>
      )}
    </View>
  )
}
