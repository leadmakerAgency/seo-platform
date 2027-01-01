import Link from "next/link"

import { StatusDot, StatusTag } from "@/components/common/status"
import { ChevronLeft, ChevronRight, Download, LoaderCircle } from "@/components/icons"
import { PageHeader } from "@/components/layout/page-header"
import { Button } from "@/components/ui/button"
import { reportHref } from "@/features/backlinks/components/mode-tabs"
import { checkView } from "@/features/backlinks/links/check-view"
import type { weekPages } from "@/features/backlinks/links/goal"
import type { ReportLink } from "@/features/backlinks/links/sheet"
import { weekLabel } from "@/features/backlinks/links/week"
import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { ClientLink, SendPanel } from "@/features/reports/components/send-panel"
import { REPORT_STATUS_META } from "@/features/reports/constants"
import { Notice } from "@/features/reviews/components/bits"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import { sendWeeklyReport } from "../actions"
import { changes, countLinks, reportable, weekDates, type WeeklyStatus } from "../data"
import { reportData, type WeeklyReport } from "../queries"
import { ApproveWeeklyButton, MakeWeeklyButton, NoteEditor, ReopenWeeklyButton, SendingSwitch } from "./weekly-controls"
import { NoteText, WeeklyDocument } from "./weekly-document"

type Props = {
  client: { id: string; name: string }
  /** The name and website the client sees, and whether emails to them are on. */
  details: { name: string; website: string | null; sendingOn: boolean }
  /** The client's Backlinks page. */
  backlinks: string
  pages: ReturnType<typeof weekPages>
  report: WeeklyReport | null
  reports: { week: string; status: WeeklyStatus }[]
  /** The week's links as they are now, for what changed and what needs a look. */
  links: ReportLink[]
  contacts: { contactEmail: string | null; manager: { name: string; email: string } | null }
  /** The client's private link; only once approved. */
  link: string | null
  canManage: boolean
  hasAi: boolean
  hasEmail: boolean
}

/** The team's page of one weekly report: make it, check it, approve it, then share or email it. */
export function WeeklyReportView(props: Props) {
  const { client, details, backlinks, pages, report, reports, canManage, hasAi } = props
  const base = `${backlinks}/weekly-report`
  const status = report?.status ?? "none"
  const meta = REPORT_STATUS_META[status]
  const draft = status === "draft"
  const writing = draft && hasAi && !report?.note && !report?.aiError

  return (
    <>
      {(writing || status === "sending") && <OverviewRefresher every={5_000} />}
      <PageHeader
        eyebrow={client.name}
        title="Weekly report"
        description="The links we placed for this client in one week. Check it, approve it, then share it as a PDF, an Excel file, a private link or an email."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg border bg-card pr-2">
              <WeekLink href={`${base}?week=${pages.prev}`} label="The week before">
                <ChevronLeft />
              </WeekLink>
              <WeekLink href={pages.next && `${base}?week=${pages.next}`} label="The week after">
                <ChevronRight />
              </WeekLink>
              <span className="text-sm font-medium tabular-nums">{weekDates(pages.week)}</span>
            </div>
            <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
            {canManage && draft && <MakeWeeklyButton clientId={client.id} week={pages.week} again />}
            {canManage && draft && <ApproveWeeklyButton id={report!.id} />}
            {canManage && report && (status === "approved" || status === "sent") && <ReopenWeeklyButton id={report.id} />}
            {report && report.rows.length > 0 && (
              <>
                {/* Plain links: the routes send the files as downloads. */}
                <Button asChild variant="outline">
                  <a href={`${base}/pdf?week=${pages.week}`}>
                    <Download />
                    {draft ? "Draft PDF" : "PDF"}
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href={`${base}/xlsx?week=${pages.week}`}>
                    <Download />
                    Excel
                  </a>
                </Button>
              </>
            )}
          </>
        }
      />

      {reports.length > 0 && (
        <nav aria-label="Reports by week" className="-mt-2 flex gap-1 overflow-x-auto pb-1">
          {reports.map((r) => (
            <Link
              key={r.week}
              href={`${base}?week=${r.week}`}
              scroll={false}
              aria-current={r.week === pages.week ? "page" : undefined}
              className={cn(
                "flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13px] whitespace-nowrap tabular-nums transition-colors",
                r.week === pages.week
                  ? "border-foreground bg-foreground text-background dark:border-input dark:bg-muted dark:text-foreground"
                  : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <StatusDot tone={REPORT_STATUS_META[r.status].tone} />
              {weekLabel(r.week)}
              <span className="sr-only">: {REPORT_STATUS_META[r.status].label}</span>
            </Link>
          ))}
        </nav>
      )}

      {!report ? (
        <NoReport {...props} />
      ) : (
        <div className="flex flex-col gap-6">
          <TeamNotes {...props} report={report} writing={writing} />
          <Facts report={report} />
          {canManage && !draft && <Sharing {...props} report={report} />}
          <WeeklyDocument
            data={reportData(details, report)}
            noteText={
              canManage && draft ? (
                <NoteEditor key={report.note} id={report.id} note={report.note} canRewrite={hasAi && !writing && report.rows.length > 0}>
                  {report.note ? (
                    <NoteText note={report.note} />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {writing ? "Claude is writing a first version. It shows up here by itself." : "No note yet. The report needs one before you can approve it."}
                    </p>
                  )}
                </NoteEditor>
              ) : undefined
            }
          />
        </div>
      )}
    </>
  )
}

function NoReport({ client, backlinks, pages, links, canManage }: Props) {
  const ready = reportable(links).length
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card px-5 py-6">
      <p className="font-medium">{ready ? "No report for this week yet" : "No links went live in this week"}</p>
      <p className="max-w-[72ch] text-sm text-muted-foreground">
        {ready
          ? `${countLinks(ready)} went live in this week${pages.current ? " so far" : ""}. ${
              canManage
                ? "Make the report, and Claude writes a short note for you to check."
                : "An admin or account manager makes the report."
            }`
          : "A report needs at least one live link from our team. Links from the outside company and links that are gone don't count."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {canManage && ready > 0 && <MakeWeeklyButton clientId={client.id} week={pages.week} />}
        <Button asChild variant="outline">
          <Link href={weekHref(backlinks, pages)}>Open the Link report</Link>
        </Button>
      </div>
    </div>
  )
}

const weekHref = (backlinks: string, pages: Props["pages"]) => `${reportHref(backlinks)}${pages.current ? "" : `&week=${pages.week}`}`

/** What only the team sees: what changed since, links that need a look, and what went wrong. */
function TeamNotes({ report, links, backlinks, pages, writing }: Props & { report: WeeklyReport; writing: boolean }) {
  const { added, removed } = changes(report.rows, links)
  const look = reportable(links).filter((l) => checkView(l).needsLook)
  const unchecked = reportable(links).filter((l) => !l.checkedAt).length
  const draft = report.status === "draft"
  const open = (
    <Button asChild variant="outline" size="sm">
      <Link href={weekHref(backlinks, pages)}>Open the Link report</Link>
    </Button>
  )
  return (
    <div className="flex flex-col gap-3 empty:hidden">
      {report.status === "sending" && (
        <Notice tone="info">
          <span className="inline-flex items-center gap-2">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            Sending the report. The page updates by itself when it&apos;s gone.
          </span>
        </Notice>
      )}
      {report.sendError && <Notice>The last send didn&apos;t go out: {report.sendError}</Notice>}
      {draft && pages.current && <Notice tone="info">This week isn&apos;t over yet, so the report shows the week so far.</Notice>}
      {(added > 0 || removed > 0) && (
        <Notice tone={draft ? "info" : "warning"}>
          The week changed after this report was made:{" "}
          {[added > 0 && `${countLinks(added)} more`, removed > 0 && `${countLinks(removed)} no longer there`].filter(Boolean).join(", ")}.{" "}
          {draft ? "Press Refresh links to update it." : "Reopen it and refresh its links if the client should see that."}
        </Notice>
      )}
      {draft && look.length > 0 && (
        <Notice action={open}>
          Team only: {look.length === 1 ? "1 link needs" : `${look.length} links need`} a look before you approve (
          {look.slice(0, 3).map((l) => l.siteName).join(", ")}
          {look.length > 3 && ` and ${look.length - 3} more`}). Mark a link as gone there, and it leaves this report when you refresh.
        </Notice>
      )}
      {draft && unchecked > 0 && (
        <Notice tone="info">{unchecked === 1 ? "1 link wasn't" : `${unchecked} links weren't`} checked yet. New links are checked within about 15 minutes.</Notice>
      )}
      {draft && report.aiError && !writing && <Notice>{report.aiError}</Notice>}
    </div>
  )
}

/** One muted line: when the links were read and who touched the report. */
function Facts({ report: r }: { report: WeeklyReport }) {
  const by = (what: string, who: string | null, at: string) => `${what}${who ? ` by ${who}` : ""} ${formatRelative(at)}`
  const bits = [
    `Links read ${formatRelative(r.rowsAt)}`,
    r.note && (r.noteByTeam ? `Note by ${r.noteBy ?? "the team"}` : "Note written by Claude"),
    r.approvedAt && by("Approved", r.approvedBy, r.approvedAt),
    r.sentAt && `${by("Sent", r.sentBy, r.sentAt)} to ${r.sentTo.join(", ")}`,
    r.viewedAt && `Opened ${formatRelative(r.viewedAt)}`,
  ].filter(Boolean)
  return <p className="text-[13px] text-muted-foreground">{bits.join(" · ")}</p>
}

/** After approving: the private link, the switch for emails to the client, and the send panel. */
function Sharing({ client, details, report, contacts, link, hasEmail }: Props & { report: WeeklyReport }) {
  return (
    <div className="flex flex-col gap-4">
      {link && (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">
            Private link
            <span className="font-normal text-muted-foreground"> · anyone with it can read this report, no sign-in</span>
          </p>
          <ClientLink url={link} />
        </div>
      )}
      {report.status !== "sending" && (
        <>
          <Notice tone="info" action={<SendingSwitch clientId={client.id} name={client.name} on={details.sendingOn} />}>
            {details.sendingOn
              ? `Weekly reports can be emailed to ${client.name}. Nothing goes out until someone presses Send.`
              : `Emails to ${client.name} are off, so this report can only go to people on your team.`}
          </Notice>
          <SendPanel
            // The suggested address follows the switch.
            key={String(details.sendingOn)}
            id={report.id}
            to={report.recipients.length ? report.recipients : details.sendingOn && contacts.contactEmail ? [contacts.contactEmail] : []}
            cc={report.cc}
            message={report.message}
            sent={report.status === "sent"}
            emailReady={hasEmail}
            manager={contacts.manager}
            send={sendWeeklyReport}
            title={details.sendingOn ? "Send to the client" : "Send to your team"}
            about="The email has the PDF and the Excel file attached, and a link to read it online."
          />
        </>
      )}
    </div>
  )
}

function WeekLink({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  if (!href)
    return (
      <Button variant="ghost" size="icon-sm" disabled aria-label={label}>
        {children}
      </Button>
    )
  return (
    <Button asChild variant="ghost" size="icon-sm" aria-label={label}>
      <Link href={href} scroll={false}>
        {children}
      </Link>
    </Button>
  )
}
