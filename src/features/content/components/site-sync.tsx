"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { ArchiveRestore, CircleAlert, ExternalLink, RefreshCw, Send, Trash2 } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { ArticleRow } from "../queries"
import { answerRemovals, checkArticleNow, checkClientSites, keepRemovedArticle } from "../site-sync/actions"
import type { PendingRemoval } from "../site-sync/queries"
import { formatInZone } from "../time"
import { useConfirm } from "./confirm"

/**
 * What the team sees when an article changes on the client's site by itself
 * (docs/plans/site-sync/00-plan.md, sections 3 to 5).
 */

const DAY = 86_400_000

/** "Checked 3 minutes ago · Check the site". Checks by itself when the article is opened. */
export function SiteCheckLine({ article: a, className }: { article: ArticleRow; className?: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [now] = useState(() => new Date())
  const [fresh, setFresh] = useState(false)
  const opened = useRef(false)
  const stale = !a.siteCheckedAt || now.getTime() - Date.parse(a.siteCheckedAt) > 60_000

  useEffect(() => {
    if (opened.current || !stale) return
    opened.current = true
    void checkArticleNow(a.id).then((r) => {
      if (!r.ok) return
      setFresh(true)
      if (r.data.changed) router.refresh()
    })
  }, [a.id, stale, router])

  const check = () =>
    start(async () => {
      const r = await checkArticleNow(a.id)
      if (!r.ok) return void toast.error(r.error)
      setFresh(true)
      if (r.data.changed) toast.success("The article was updated from the site")
      else toast.success(a.removedAt ? "Still not on the site" : "It's on the site, as it was sent")
      router.refresh()
    })

  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground", className)}>
      <span>{fresh ? "Checked on the site just now" : a.siteCheckedAt ? `Checked on the site ${formatRelative(a.siteCheckedAt, now)}` : "Not checked on the site yet"}</span>
      <button type="button" disabled={pending} onClick={check} className="inline-flex items-center gap-1 text-brand hover:underline disabled:opacity-60">
        <RefreshCw className={cn("size-3", pending && "animate-spin")} aria-hidden />
        {pending ? "Checking…" : "Check the site"}
      </button>
    </p>
  )
}

/** The Articles tab looks at the client's sites once when it opens. */
export function SiteWatch({ clientId }: { clientId: string }) {
  const router = useRouter()
  useEffect(() => {
    let stale = false
    void checkClientSites(clientId).then(
      (r) => {
        if (!stale && r.changed) router.refresh()
      },
      () => undefined,
    )
    return () => {
      stale = true
    }
  }, [clientId, router])
  return null
}

/** The box on an article that was deleted or unpublished on the site. */
export function RemovedBox({
  article: a,
  siteLabel,
  tz,
  canWrite,
  canPublish,
  busy,
  onPublishAgain,
  onDelete,
  posts,
  postHref,
  redirectsHref,
}: {
  article: ArticleRow
  siteLabel: string
  tz: string
  canWrite: boolean
  /** The site is connected and set up. */
  canPublish: boolean
  busy: boolean
  onPublishAgain: () => void
  onDelete: () => void
  /** Posts still to go out that link to it. */
  posts: { id: string; title: string; scheduled: boolean }[]
  postHref: (id: string) => string
  /** On-page SEO → Redirects, for Connector sites. */
  redirectsHref: string | null
}) {
  const [pending, start] = useTransition()
  const deleted = a.removedHow === "deleted"
  const commit = a.removedRef && /^https:\/\/github\.com\//.test(a.removedRef) ? a.removedRef : null
  return (
    <div className="flex flex-col gap-3 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm">
      <div className="flex items-start gap-2">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium">{deleted ? "Deleted on the site" : "Unpublished on the site"}</p>
          <p className="text-xs">
            {a.removedAt && formatInZone(a.removedAt, tz)}
            {a.removedBy && ` · by ${a.removedBy}`}
            {commit && (
              <>
                {" · "}
                <a href={commit} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2">
                  see the change
                  <ExternalLink className="size-3" aria-hidden />
                </a>
              </>
            )}
          </p>
          <p>
            {deleted
              ? `It isn't on ${siteLabel} any more.${a.deleteAfter ? ` It's deleted here on ${formatInZone(a.deleteAfter, tz, { hour: undefined, minute: undefined, year: "numeric", month: "long" })}.` : ""}`
              : `It's switched off on ${siteLabel}, but the post is still there.`}
          </p>
        </div>
      </div>
      {posts.length > 0 && (
        <div className="text-xs">
          <p className="font-medium">
            {posts.length === 1 ? "A post links to it" : `${posts.length} posts link to it`}. Change the link before {posts.length === 1 ? "it goes" : "they go"} out:
          </p>
          <ul className="mt-1 list-disc pl-4">
            {posts.slice(0, 5).map((p) => (
              <li key={p.id}>
                <Link href={postHref(p.id)} className="underline underline-offset-2">
                  {p.title}
                </Link>
                {p.scheduled ? " (scheduled)" : " (draft)"}
              </li>
            ))}
          </ul>
        </div>
      )}
      {redirectsHref && deleted && (
        <p className="text-xs">
          Visitors of the old address get an error.{" "}
          <Link href={redirectsHref} className="underline underline-offset-2">
            Send them to another page
          </Link>
        </p>
      )}
      {canWrite && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || pending || !canPublish} onClick={onPublishAgain}>
            <Send />
            Publish again
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || pending}
            onClick={() =>
              start(async () => {
                const r = await keepRemovedArticle(a.id)
                if (r.ok) toast.success("It's a draft now")
                else toast.error(r.error)
              })
            }
          >
            <ArchiveRestore />
            Keep as a draft
          </Button>
          {deleted && (
            <Button size="sm" variant="ghost" className="text-danger hover:text-danger" disabled={busy || pending} onClick={onDelete}>
              <Trash2 />
              Delete now
            </Button>
          )}
        </div>
      )}
      {canWrite && <p className="text-xs text-muted-foreground">If you edit it here, it becomes a draft.</p>}
    </div>
  )
}

/** "Deletes in 12 days", for the Removed list. */
export function expiresIn(deleteAfter: string | null, now: Date): string | null {
  if (!deleteAfter) return null
  const days = Math.max(0, Math.ceil((Date.parse(deleteAfter) - now.getTime()) / DAY))
  return days <= 1 ? "Deleted here within a day" : `Deleted here in ${days} days`
}

/** Many articles vanished at once: nothing is removed until a person says so. */
export function PendingRemovals({ sites, canWrite }: { sites: PendingRemoval[]; canWrite: boolean }) {
  const confirm = useConfirm()
  const [pending, start] = useTransition()
  const answer = (s: PendingRemoval, remove: boolean) =>
    start(async () => {
      const r = await answerRemovals(s.kind, s.id, remove)
      if (!r.ok) toast.error(r.error)
      else if (remove) toast.success(`Moved to Removed: ${r.data.changed} ${r.data.changed === 1 ? "article" : "articles"}`)
      else toast.success(r.data.changed ? "Checked again and updated" : "Checked again. They are still missing on the site")
    })
  return sites.map((s) => {
    const n = s.articles.length
    return (
      <div key={`${s.kind}-${s.id}`} className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-4 text-sm">
        <div className="flex items-start gap-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div className="flex flex-col gap-1">
            <p className="font-medium">
              {n} {n === 1 ? "article seems" : "articles seem"} to be gone from {s.site}. Is that right?
            </p>
            <p>So many at once can also mean a problem with the site, so nothing was removed here yet.</p>
            <ul className="mt-1 list-disc pl-4 text-[13px]">
              {s.articles.slice(0, 8).map((a) => (
                <li key={a.id}>{a.title}</li>
              ))}
              {n > 8 && <li>and {n - 8} more</li>}
            </ul>
          </div>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={pending}
              onClick={async () => {
                const ok = await confirm({
                  title: `Remove ${n} ${n === 1 ? "article" : "articles"}?`,
                  description: "They move to Removed, where you can bring each one back for 30 days.",
                  action: "Yes, remove them",
                  danger: true,
                })
                if (ok) answer(s, true)
              }}
            >
              Yes, remove them
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => answer(s, false)}>
              <RefreshCw className={cn(pending && "animate-spin")} />
              No, check again
            </Button>
          </div>
        )}
      </div>
    )
  })
}
