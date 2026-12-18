"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { StatusTag } from "@/components/common/status"
import { FileText, Pencil, RotateCcw } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { saveIdea } from "@/features/content/upgrade-actions"
import type { KeywordRoleInfo } from "@/features/rankings/queries"
import { agencyMonth } from "@/lib/dates"
import { formatDate } from "@/lib/format"
import { likelyGroup } from "@/lib/keyword-role/likely"
import { KEYWORD_ROLES, RESULT_KINDS, ROLE_GROUP, type KeywordRole } from "@/lib/keyword-role/types"
import { cn } from "@/lib/utils"
import { clearKeywordRole, setKeywordRole } from "../actions"
import {
  CONFIDENCE_LABEL,
  GROUP_META,
  RESULT_META,
  ROLE_FILTER_GROUP,
  ROLE_FILTERS,
  ROLE_ISSUE,
  ROLE_META,
  roleLabel,
  type RoleFilter,
  type RoleIssue,
} from "../constants"

/** The "Belongs on" cell: the role, how sure, the reason on hover. */
export function RoleCell({ role, onOpen }: { role: KeywordRoleInfo | null | undefined; onOpen: () => void }) {
  if (!role) return <span className="text-[13px] text-muted-foreground">Working it out…</span>
  const group = ROLE_GROUP[role.role]
  return (
    <button
      type="button"
      onClick={onOpen}
      title={role.reason ?? undefined}
      className="flex flex-col items-start gap-0.5 text-left outline-none hover:underline focus-visible:underline"
    >
      <StatusTag tone={GROUP_META[group].tone}>{roleLabel(role.role, role.page)}</StatusTag>
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {role.source === "manual" ? (
          <>
            <Pencil className="size-3" aria-hidden />
            Set by hand
          </>
        ) : (
          CONFIDENCE_LABEL[role.confidence]
        )}
      </span>
    </button>
  )
}

/** The role filters above the table: site pages, articles, mixed, off topic, and role warnings. */
export function RoleFilters({
  counts,
  issues,
  filter,
  href,
}: {
  counts: Record<RoleFilter, number>
  issues: Record<RoleIssue, number>
  filter: string
  href: (f: RoleFilter | RoleIssue) => string
}) {
  const shown = ROLE_FILTERS.filter((f) => counts[f] > 0)
  const warn = (Object.keys(ROLE_ISSUE) as RoleIssue[]).filter((i) => issues[i] > 0)
  if (!shown.length) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]" role="group" aria-label="Filter keywords by where they belong">
      <span className="mr-1 text-muted-foreground">Belongs on:</span>
      {shown.map((f) => (
        <Chip key={f} href={href(f)} active={filter === f}>
          {GROUP_META[ROLE_FILTER_GROUP[f]].plural} <span className="tabular-nums">{counts[f]}</span>
        </Chip>
      ))}
      {warn.map((i) => (
        <Chip key={i} href={href(i)} active={filter === i} title={ROLE_ISSUE[i].help} warning>
          {ROLE_ISSUE[i].label} <span className="tabular-nums">{issues[i]}</span>
        </Chip>
      ))}
    </div>
  )
}

function Chip({
  href,
  active,
  title,
  warning,
  children,
}: {
  href: string
  active: boolean
  title?: string
  warning?: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      title={title}
      className={cn(
        "rounded-full border bg-card px-2.5 py-0.5 hover:bg-muted",
        warning && "border-warning/40",
        active && "border-brand bg-brand-soft text-brand hover:bg-brand-soft",
      )}
    >
      {children}
    </Link>
  )
}

/** The panel section "Where this keyword belongs": the reason, Google's top 10 and the override. */
export function RoleSection({
  keywordId,
  phrase,
  role,
  issues,
  canManage,
  clientId,
  contentHref,
  settingsHref,
}: {
  keywordId: string
  phrase: string
  role: KeywordRoleInfo | null | undefined
  issues: RoleIssue[]
  canManage: boolean
  clientId: string
  contentHref: string
  settingsHref: string
}) {
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()
  const ev = role?.evidence ?? null
  const serp = ev?.serp ?? null
  const group = role ? ROLE_GROUP[role.role] : null

  const reset = () =>
    startTransition(async () => {
      const r = await clearKeywordRole(keywordId)
      if (!r.ok) toast.error(r.error)
      else toast.success("The app decides again. It's worked out in a moment.")
    })

  const planArticle = () =>
    startTransition(async () => {
      const r = await saveIdea(clientId, {
        kind: "article",
        title: phrase.charAt(0).toUpperCase() + phrase.slice(1),
        month: agencyMonth(),
        plannedOn: null,
        keywordId,
        assigneeId: null,
        labelId: null,
        note: role?.page ? `Supports the ${role.page} page: link to it.` : null,
      })
      if (!r.ok) toast.error(r.error)
      else toast.success("Added to this month's content plan.")
    })

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`role-${keywordId}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 id={`role-${keywordId}`} className="text-sm font-semibold">
          Where this keyword belongs
        </h3>
        {canManage && role && !editing && (
          <div className="flex gap-1">
            {role.source === "manual" && (
              <Button variant="ghost" size="sm" onClick={reset} disabled={pending}>
                <RotateCcw />
                Let the app decide
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              Change
            </Button>
          </div>
        )}
      </div>

      {!role ? (
        <p className="text-[13px] text-muted-foreground">
          The app works this out within a few minutes of adding a keyword.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusTag tone={GROUP_META[ROLE_GROUP[role.role]].tone}>{roleLabel(role.role, role.page)}</StatusTag>
            <span className="text-xs text-muted-foreground">
              {role.source === "manual"
                ? `Set by hand${role.setAt ? ` on ${formatDate(role.setAt)}` : ""}`
                : `${CONFIDENCE_LABEL[role.confidence]} · worked out by the app`}
            </span>
          </div>
          <p className="text-[13px] text-muted-foreground">{ROLE_META[role.role].help}</p>
          {role.source === "manual" && role.note && <p className="text-[13px]">Note: {role.note}</p>}
          {role.source === "manual" && role.auto && (role.auto !== role.role || role.autoPage !== role.page) && (
            <p className="text-[13px] text-muted-foreground">The app would say: {roleLabel(role.auto, role.autoPage)}.</p>
          )}
          {role.reason && <p className="text-[13px]">{role.reason}</p>}
          {ev?.advice && (
            <p className="rounded-md border-l-2 border-warning bg-warning-soft px-3 py-2 text-[13px]">{ev.advice}</p>
          )}
          {issues.map((i) => (
            <p key={i} className="rounded-md border-l-2 border-warning bg-warning-soft px-3 py-2 text-[13px]">
              <span className="font-medium">{ROLE_ISSUE[i].label}.</span> {ROLE_ISSUE[i].help}
            </p>
          ))}
        </>
      )}

      {editing && role && (
        <RoleEditor
          keywordId={keywordId}
          role={role}
          onDone={() => setEditing(false)}
        />
      )}

      {serp ? (
        <SerpEvidence serp={serp} />
      ) : (
        role && (
          <p className="text-[13px] text-muted-foreground">
            Google&apos;s results for this keyword aren&apos;t stored yet. They come with the next weekly
            check, or with Check now; until then the role comes from the wording and the client&apos;s
            services.
          </p>
        )
      )}

      {canManage && role && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {group === "article" && (
            <Button variant="outline" size="sm" onClick={planArticle} disabled={pending}>
              <FileText />
              Plan an article
            </Button>
          )}
          {group === "article" && (
            <Link href={`${contentHref}?tab=calendar`} className="text-brand hover:underline">
              Content plan
            </Link>
          )}
          {!ev?.service && group === "page" && (
            <Link href={settingsHref} className="text-brand hover:underline">
              Services and cities
            </Link>
          )}
        </div>
      )}
    </section>
  )
}

function SerpEvidence({ serp }: { serp: NonNullable<NonNullable<KeywordRoleInfo["evidence"]>["serp"]> }) {
  const counts = RESULT_KINDS.filter((k) => serp.counts[k] > 0).map((k) => `${serp.counts[k]} ${serp.counts[k] === 1 ? RESULT_META[k].label.toLowerCase() : RESULT_META[k].plural}`)
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <p className="text-xs font-medium text-muted-foreground">
        Google&apos;s top {serp.top.length}
        {serp.checkedAt ? ` · ${formatDate(serp.checkedAt)}` : ""}
      </p>
      <ol className="flex gap-1" aria-label="What kind of page each of Google's top results is">
        {serp.top.map((r) => (
          <li
            key={`${r.rank}-${r.url}`}
            title={`#${r.rank} ${r.domain ?? ""}: ${RESULT_META[r.kind].label}${r.own ? " (the client)" : ""}`}
            className={cn("size-4 rounded-[3px]", RESULT_META[r.kind].className, r.own && "ring-2 ring-foreground ring-offset-1 ring-offset-card")}
          />
        ))}
      </ol>
      <p className="text-[13px]">
        {counts.join(", ")}
        {serp.localPackAt ? ` · map pack${serp.localPackAt <= 3 ? " near the top" : " lower down"}` : ""}
        {serp.peopleAlsoAsk ? " · People also ask" : ""}
        {serp.featuredSnippet ? " · featured snippet" : ""}
      </p>
      <details className="text-[13px]">
        <summary className="cursor-pointer text-brand hover:underline">Show the results</summary>
        <ol className="mt-2 flex flex-col gap-1.5">
          {serp.top.map((r) => (
            <li key={`${r.rank}-${r.url}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2">
              <span className="text-right text-muted-foreground tabular-nums">{r.rank}</span>
              <span className="flex min-w-0 flex-col">
                <a href={r.url} target="_blank" rel="noreferrer nofollow" className="truncate hover:underline">
                  {r.title || r.domain || r.url}
                </a>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span aria-hidden className={cn("size-2.5 rounded-[2px]", RESULT_META[r.kind].className)} />
                  {RESULT_META[r.kind].label} · {r.domain}
                  {r.own && <span className="font-medium text-foreground">· the client</span>}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}

const PAGE_ROLES: KeywordRole[] = ["service", "city", "faq"]

function RoleEditor({ keywordId, role, onDone }: { keywordId: string; role: KeywordRoleInfo; onDone: () => void }) {
  const [value, setValue] = useState<KeywordRole>(role.role)
  const [page, setPage] = useState(role.page ?? "")
  const [note, setNote] = useState(role.note ?? "")
  const [pending, startTransition] = useTransition()
  const save = () =>
    startTransition(async () => {
      const r = await setKeywordRole(keywordId, value, PAGE_ROLES.includes(value) ? page : null, note)
      if (!r.ok) toast.error(r.error)
      else {
        toast.success("Saved. The app keeps this until you let it decide again.")
        onDone()
      }
    })
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <Select value={value} onValueChange={(v) => setValue(v as KeywordRole)}>
        <SelectTrigger aria-label="Where this keyword belongs" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {KEYWORD_ROLES.map((r) => (
            <SelectItem key={r} value={r}>
              {ROLE_META[r].label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {PAGE_ROLES.includes(value) && (
        <Input
          value={page}
          onChange={(e) => setPage(e.target.value)}
          placeholder={value === "city" ? "Which city" : "Which service"}
          aria-label={value === "city" ? "Which city" : "Which service"}
          maxLength={200}
        />
      )}
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why (optional)" aria-label="Why" maxLength={500} />
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** "For a site page" / "For an article": the quick guess on research and scan suggestions. */
export function LikelyTag({ phrase, intent }: { phrase: string; intent: string | null | undefined }) {
  const g = likelyGroup(phrase, intent)
  if (!g) return null
  return (
    <span
      className="text-xs text-muted-foreground"
      title="A first guess from the wording and intent. Once tracked, Google's results decide."
    >
      {g === "page" ? "For a site page" : "For an article"}
    </span>
  )
}
