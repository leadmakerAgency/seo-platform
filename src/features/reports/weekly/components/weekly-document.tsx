import type { ReactNode } from "react"

import { LeadMakerMark } from "@/components/brand/leadmaker-mark"
import { displayUrl } from "@/lib/format"
import { Table } from "../../components/report-parts"
import { byType, countLinks, linkKind, weekDates, type WeeklyReportData } from "../data"

/** The weekly report as people read it on screen: the team's page and the client's private link. */
export function WeeklyDocument({ data, noteText }: { data: WeeklyReportData; noteText?: ReactNode }) {
  const types = byType(data.rows)
  return (
    <article className="@container flex flex-col gap-10">
      <header className="flex flex-col gap-5 rounded-lg border bg-card p-6">
        <LeadMakerMark />
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-brand uppercase">Weekly Work Report</p>
          <h2 className="font-heading text-2xl font-semibold tracking-tight">{data.client}</h2>
          <p className="text-sm text-muted-foreground tabular-nums">Week of {weekDates(data.week)}</p>
          {data.website && <p className="text-sm text-muted-foreground">{displayUrl(data.website)}</p>}
        </div>
      </header>

      {(noteText || data.note) && (
        <Section id="note" title="What we did and why">
          {noteText ?? <NoteText note={data.note} />}
        </Section>
      )}

      <Section id="totals" title={`${countLinks(data.rows.length)} went live`}>
        <div className="max-w-md">
          <Table
            caption="Links by type"
            rows={types}
            rowKey={(t) => t.sheet}
            columns={[
              { key: "type", label: "Type", cell: (t) => t.label },
              { key: "links", label: "Links", align: "right", cell: (t) => t.rows.length },
            ]}
          />
        </div>
      </Section>

      {types.map((t) => (
        <Section key={t.sheet} id={t.sheet} title={t.label}>
          <Table
            caption={t.label}
            rows={t.rows.map((r, i) => ({ ...r, n: i + 1 }))}
            rowKey={(r) => r.id}
            columns={[
              { key: "n", label: "S.No", className: "w-14 tabular-nums", cell: (r) => r.n },
              { key: "site", label: "Website", className: "min-w-32 @2xl:w-56", cell: (r) => r.site },
              {
                key: "url",
                label: t.header,
                className: "min-w-56",
                cell: (r) => (
                  <>
                    <a href={r.url} target="_blank" rel="noreferrer" className="break-all text-brand hover:underline">
                      {r.url}
                    </a>
                    {linkKind(r) && <span className="block text-xs text-muted-foreground">{linkKind(r)}</span>}
                  </>
                ),
              },
            ]}
          />
        </Section>
      ))}
      <footer className="border-t pt-4 text-center text-xs text-muted-foreground">LeadMaker · Lead generation built for growth</footer>
    </article>
  )
}

export function NoteText({ note }: { note: string | null }) {
  if (!note) return null
  return <p className="max-w-[72ch] text-[15px] leading-relaxed whitespace-pre-line">{note}</p>
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <h3 id={`${id}-title`} className="border-b pb-2 text-[15px] leading-[22px] font-semibold">
        {title}
      </h3>
      {children}
    </section>
  )
}
