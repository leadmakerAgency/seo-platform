import "server-only"

import { Fragment } from "react"

import { Document, Image, Page, Text, View } from "@react-pdf/renderer"

import { s, Table, Watermark } from "../pdf/document"
import { logo } from "../pdf/theme"
import { siteLabel } from "../figures"
import { byType, countLinks, linkKind, weekDates, type WeeklyReportData } from "./data"

/** The weekly report as a PDF: one flowing document with the same parts as the page. LeadMaker only. */
export function WeeklyPdf({ data, draft }: { data: WeeklyReportData; draft: boolean }) {
  const types = byType(data.rows)
  const dates = weekDates(data.week)
  return (
    <Document title={`${data.client} · Weekly Work Report · ${dates}`} author="LeadMaker" creator="LeadMaker" producer="LeadMaker" language="en-US">
      <Page size="LETTER" style={s.page} wrap>
        {draft && <Watermark />}
        <Text style={s.footLeft} fixed>
          LeadMaker · Lead generation built for growth
        </Text>
        <Text style={s.footRight} fixed render={({ pageNumber, totalPages }) => `${data.client} · Page ${pageNumber} of ${totalPages}`} />

        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf images have no alt text */}
        <Image src={logo()} style={{ width: 120, marginBottom: 22 }} />
        <Text style={s.eyebrow}>Weekly Work Report</Text>
        <Text style={[s.h1, { fontSize: 22, marginTop: 4 }]}>{data.client}</Text>
        <Text style={[s.muted, { marginTop: 5, marginBottom: 20, fontSize: 10.5 }]}>
          {[`Week of ${dates}`, data.website && siteLabel(data.website)].filter(Boolean).join(" · ")}
        </Text>

        {data.note && (
          <View style={s.section}>
            <Text style={[s.h2, { marginBottom: 6 }]}>What we did and why</Text>
            {data.note.split(/\n{2,}/).map((p, i) => (
              <Text key={i} style={{ fontSize: 10.5, lineHeight: 1.5, marginBottom: 6 }}>
                {p}
              </Text>
            ))}
          </View>
        )}

        <View wrap={false}>
          <Text style={s.h2}>{countLinks(data.rows.length)} went live</Text>
          <Table
            rows={types}
            cols={[
              { label: "Type", flex: 4, cell: (t) => t.label },
              { label: "Links", flex: 1, right: true, cell: (t) => String(t.rows.length) },
            ]}
          />
        </View>

        {types.map((t) => (
          // Not in a View of its own: react-pdf only moves a heading to the next page when something stands before it.
          <Fragment key={t.sheet}>
            <Text style={[s.h2, { marginTop: 16 }]} minPresenceAhead={100}>
              {t.label}
            </Text>
            <Table
              rows={t.rows.map((r, i) => ({ ...r, n: i + 1 }))}
              cols={[
                { label: "S.No", flex: 0.6, cell: (r) => String(r.n) },
                { label: "Website", flex: 2.4, cell: (r) => r.site },
                { label: t.header, flex: 6, cell: (r) => r.url, href: (r) => r.url, sub: linkKind },
              ]}
            />
          </Fragment>
        ))}
      </Page>
    </Document>
  )
}
