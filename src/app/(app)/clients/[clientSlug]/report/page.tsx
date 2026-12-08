import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { StatusDot, StatusTag } from "@/components/common/status"
import { ChevronLeft, ChevronRight, Download, LoaderCircle } from "@/components/icons"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { Notice } from "@/features/reviews/components/bits"
import { NarrativeEditor } from "@/features/reports/components/narrative-editor"
import { ApproveButton, HideSectionButton, MakeReportButton, ReopenButton } from "@/features/reports/components/report-controls"
import { ClientLink, SendPanel } from "@/features/reports/components/send-panel"
import { NextPlan, ReportDocument, SummaryText } from "@/features/reports/components/report-document"
import { REPORT_STATUS_META } from "@/features/reports/constants"
import { getReport, getReportContacts, getReportMonths, type ReportMonth, type TeamReport } from "@/features/reports/queries"
import { reportPageUrl } from "@/features/reports/send"
import { SECTION_KEYS, type SectionKey } from "@/features/reports/types"
import { getCurrentMember } from "@/lib/auth"
import { hasAnthropicKey, hasReportEmail } from "@/lib/env.server"
import { requestOrigin } from "@/lib/origin"
import { addMonths, agencyMonth, formatMonth, parseMonth } from "@/lib/dates"
import { formatRelative } from "@/lib/format"
import { clientHref, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Monthly report" }

type Props = PageProps<"/clients/[clientSlug]/report">

export default function ReportPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-8">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("report")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([params, searchParams, getCurrentMember()])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const currentMonth = agencyMonth()
  const { first, months, latest } = await getReportMonths(client.id, currentMonth)
  const raw = Array.isArray(search.month) ? search.month[0] : search.month
  const asked = parseMonth(raw, currentMonth)
  const lastMonth = addMonths(currentMonth, -1)
  const month =
    asked && asked >= first ? asked : (latest ?? (lastMonth >= first ? lastMonth : currentMonth))

  const report = await getReport(client.id, month)
  const canManage = can(member.role, "reports.manage")
  const base = clientHref(client.slug, "report")
  const hrefFor = (m: string) => `${base}?month=${m.slice(0, 7)}`
  const prev = addMonths(month, -1)
  const next = addMonths(month, 1)
  const status = report?.status ?? "none"
  const meta = REPORT_STATUS_META[status]
  const busy = status === "generating" || status === "sending"
  const canRefresh = canManage && (status === "draft" || status === "failed")

  return (
    <>
      {busy && <OverviewRefresher every={5_000} />}
      <PageHeader
        eyebrow={client.name}
        title="Monthly report"
        description="What we did for this client in the month and what it brought them. Check it, approve it, then email it as a PDF."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg border bg-card pr-2">
              <MonthLink href={prev >= first ? hrefFor(prev) : null} label="Previous month">
                <ChevronLeft />
              </MonthLink>
              <MonthLink href={next <= currentMonth ? hrefFor(next) : null} label="Next month">
                <ChevronRight />
              </MonthLink>
              <span className="text-sm font-medium tabular-nums">{formatMonth(month, true)}</span>
            </div>
            <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
            {canRefresh && report?.data && <MakeReportButton clientId={client.id} month={month} refresh variant="outline" />}
            {canManage && report?.data && status === "draft" && <ApproveButton id={report.id} />}
            {canManage && report && ["approved", "sent"].includes(status) && (
              <ReopenButton id={report.id} sent={status === "sent"} />
            )}
            {report?.data && (
              <Button asChild variant="outline">
                {/* A plain link: the route sends the file as a download. */}
                <a href={`${base}/pdf?month=${month.slice(0, 7)}`}>
                  <Download />
                  {["approved", "sending", "sent"].includes(status) ? "Download PDF" : "Download draft PDF"}
                </a>
              </Button>
            )}
          </>
        }
      />

      <History months={months} selected={month} hrefFor={hrefFor} />

      {month === currentMonth && (
        <Notice tone="info">
          {formatMonth(month)} isn&apos;t over yet, so this report shows the month so far. The full report is
          made automatically on the 1st.
        </Notice>
      )}

      <Body report={report} clientId={client.id} month={month} canManage={canManage} />
    </>
  )
}

function Body({ report, clientId, month, canManage }: { report: TeamReport | null; clientId: string; month: string; canManage: boolean }) {
  const label = formatMonth(month, true)

  if (!report) {
    return (
      <Panel
        title={`No report for ${label} yet`}
        text={
          canManage
            ? "Making it reads the month's rankings, Business Profile, Search Console, AI answers, backlinks, content, reviews and work, then Claude writes the summary for you to check."
            : "An admin or account manager makes it. Reports for last month are also made automatically on the 1st."
        }
        action={canManage ? <MakeReportButton clientId={clientId} month={month} /> : null}
      />
    )
  }

  const making = report.status === "generating"
  if (!report.data) {
    if (making) {
      return (
        <Panel
          icon={<LoaderCircle aria-hidden className="size-5 animate-spin text-muted-foreground" />}
          title="Making the report"
          text={`Reading the numbers for ${label} and writing the summary. This takes about a minute; the page updates by itself.`}
        />
      )
    }
    return (
      <Panel
        title={report.status === "failed" ? "The report didn't finish" : "This report needs its numbers again"}
        text={
          report.genError ??
          "It was made by an older version of the app. Refresh it to read the month again."
        }
        action={canManage ? <MakeReportButton clientId={clientId} month={month} refresh /> : null}
      />
    )
  }

  const editable = canManage && report.status === "draft"
  const tools: Partial<Record<SectionKey, React.ReactNode>> = {}
  if (editable) {
    for (const key of SECTION_KEYS) {
      if (key === "summary") continue
      tools[key] = <HideSectionButton id={report.id} section={key} hidden={report.hidden.includes(key)} />
    }
  }
  const editor = (part: "summary" | "next") =>
    editable ? (
      <NarrativeEditor id={report.id} narrative={report.narrative} part={part} canRewrite={hasAnthropicKey()}>
        {part === "summary" ? <SummaryText narrative={report.narrative} /> : <NextPlan narrative={report.narrative} mode="team" />}
      </NarrativeEditor>
    ) : undefined

  return (
    <div className="flex flex-col gap-6">
      {making && (
        <Notice tone="info">
          <span className="inline-flex items-center gap-2">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            Refreshing the numbers. The page updates by itself when they&apos;re in.
          </span>
        </Notice>
      )}
      {report.genError && !making && <Notice>The last refresh didn&apos;t finish: {report.genError}</Notice>}
      {report.aiError && report.status === "draft" && <Notice>{report.aiError}</Notice>}
      <ReportFacts report={report} />
      {canManage && <Delivery report={report} clientId={clientId} />}
      <ReportDocument
        data={report.data}
        narrative={report.narrative}
        hidden={report.hidden}
        mode="team"
        tools={tools}
        summaryText={editor("summary")}
        nextText={editor("next")}
      />
    </div>
  )
}

/**
 * Sending (docs/plans/monthly-report/07-send.md): the client's link once sent, the last send
 * problem, and the send panel while the report is approved or sent.
 */
async function Delivery({ report, clientId }: { report: TeamReport; clientId: string }) {
  const sending = report.status === "sending"
  const canSend = report.status === "approved" || report.status === "sent"
  if (!sending && !canSend) return null
  const [contacts, origin] = await Promise.all([getReportContacts(clientId), requestOrigin()])
  const link = report.viewToken && report.sentAt ? reportPageUrl(origin, report.viewToken) : null
  return (
    <div className="flex flex-col gap-4">
      {sending && (
        <Notice tone="info">
          <span className="inline-flex items-center gap-2">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            Sending the report. The page updates by itself when it&apos;s gone.
          </span>
        </Notice>
      )}
      {report.sendError && !sending && <Notice>The last send didn&apos;t go out: {report.sendError}</Notice>}
      {link && (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">
            Client link
            <span className="font-normal text-muted-foreground">
              {" "}
              · sent to {report.sentTo.join(", ")}
            </span>
          </p>
          <ClientLink url={link} />
        </div>
      )}
      {canSend && (
        <SendPanel
          id={report.id}
          to={report.recipients.length ? report.recipients : contacts.contactEmail ? [contacts.contactEmail] : []}
          cc={report.cc}
          message={report.message}
          sent={report.status === "sent"}
          emailReady={hasReportEmail()}
          manager={contacts.manager}
        />
      )}
    </div>
  )
}

/** One muted line: when the numbers were read and who touched the report. */
function ReportFacts({ report }: { report: TeamReport }) {
  const bits = [
    report.dataAt && `Numbers read ${formatRelative(report.dataAt)}`,
    report.narrativeSource === "team" && report.narrativeBy
      ? `Text edited by ${report.narrativeBy}`
      : report.narrativeSource === "ai"
        ? "Text written by Claude"
        : null,
    report.approvedAt && `Approved${report.approvedBy ? ` by ${report.approvedBy}` : ""} ${formatRelative(report.approvedAt)}`,
    report.sentAt && `Sent${report.sentBy ? ` by ${report.sentBy}` : ""} ${formatRelative(report.sentAt)}`,
    report.viewedAt && `Opened by the client ${formatRelative(report.viewedAt)}`,
  ].filter(Boolean)
  if (!bits.length) return null
  return <p className="text-[13px] text-muted-foreground">{bits.join(" · ")}</p>
}

function History({ months, selected, hrefFor }: { months: ReportMonth[]; selected: string; hrefFor: (m: string) => string }) {
  if (months.length < 2) return null
  return (
    <nav aria-label="Reports by month" className="-mt-2 flex gap-1 overflow-x-auto pb-1">
      {months.map((m) => {
        const meta = REPORT_STATUS_META[m.status ?? "none"]
        const active = m.month === selected
        return (
          <Link
            key={m.month}
            href={hrefFor(m.month)}
            scroll={false}
            aria-current={active ? "page" : undefined}
            title={`${formatMonth(m.month, true)}: ${meta.label}`}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13px] whitespace-nowrap transition-colors",
              active
                ? "border-foreground bg-foreground text-background dark:border-input dark:bg-muted dark:text-foreground"
                : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <StatusDot tone={meta.tone} />
            {formatMonth(m.month, m.month.slice(5, 7) === "01")}
            <span className="sr-only">: {meta.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

function Panel({ title, text, action, icon }: { title: string; text: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-card px-5 py-6">
      {icon}
      <div className="flex flex-col gap-1">
        <p className="font-medium">{title}</p>
        <p className="max-w-[72ch] text-sm text-muted-foreground">{text}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  )
}

function MonthLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  if (!href) {
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={label}>
        {children}
      </Button>
    )
  }
  return (
    <Button asChild variant="ghost" size="icon-sm" aria-label={label}>
      <Link href={href} scroll={false}>
        {children}
      </Link>
    </Button>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-8 w-[600px] max-w-full rounded-md" />
      <Skeleton className="h-[220px] w-full rounded-lg" />
      <Skeleton className="h-[420px] w-full rounded-lg" />
    </div>
  )
}
