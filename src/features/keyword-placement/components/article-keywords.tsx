"use client"

import Link from "next/link"
import { toast } from "sonner"

import { Check, ChevronRight, CircleAlert, Copy, Target } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import type { CompiledKeyword } from "@/lib/keyword-match/match"
import { usedALot, ZONE_LABEL, ZONES, type Hit, type Zone } from "@/lib/keyword-match/zones"
import { cn } from "@/lib/utils"

/** The page a tracked keyword is meant for, when that isn't this article. */
export type OtherTarget = { label: string; href: string | null; articleId: string | null }

const has = (hit: Hit | undefined, zone: Zone) => Boolean(hit?.zones[zone])

const count = (h: Hit) =>
  [h.exact ? `${h.exact}×` : null, h.close ? `${h.close} close` : null].filter(Boolean).join(" · ")

/**
 * "Keywords in this article" (plan section 6a): the focus keyword with its checklist, the other
 * tracked keywords found, and the ones not used yet. Counts are never a target to raise.
 */
export function ArticleKeywords({
  keywords,
  tracked,
  focusId,
  hits,
  words,
  on,
  onToggle,
  onJump,
  otherTarget,
  isTarget,
  onMakeTarget,
  rankingsHref,
}: {
  keywords: CompiledKeyword[]
  tracked: number
  focusId: string | null
  hits: Hit[]
  words: number
  on: boolean
  onToggle: (on: boolean) => void
  onJump: (id: string) => void
  otherTarget: OtherTarget | null
  /** This article is the focus keyword's target page. */
  isTarget: boolean
  /** Offered when the focus keyword is tracked and has no target page yet. */
  onMakeTarget: (() => void) | null
  rankingsHref: string
}) {
  const byId = new Map(hits.map((h) => [h.keywordId, h]))
  const focus = keywords.find((k) => k.id === focusId) ?? null
  const focusHit = focusId ? byId.get(focusId) : undefined
  const found = keywords
    .filter((k) => k.id !== focusId && byId.has(k.id))
    .sort((a, b) => {
      const x = byId.get(a.id)!
      const y = byId.get(b.id)!
      return y.exact - x.exact || y.close - x.close || a.phrase.localeCompare(b.phrase)
    })
  const missing = keywords.filter((k) => k.id !== focusId && !byId.has(k.id))
  const heavy = keywords.filter((k) => usedALot(byId.get(k.id)?.exact ?? 0, k.words.length, words))

  const checklist: { zone: string; ok: boolean; label: string }[] = [
    { zone: "h1", ok: has(focusHit, "h1"), label: "Title" },
    { zone: "early", ok: Boolean(focusHit?.early), label: "First 100 words" },
    { zone: "heading", ok: has(focusHit, "heading"), label: "A heading" },
    { zone: "text", ok: has(focusHit, "text"), label: "Text" },
    { zone: "seo_title", ok: has(focusHit, "seo_title"), label: "SEO title" },
    { zone: "meta", ok: has(focusHit, "meta"), label: "Meta description" },
    { zone: "address", ok: has(focusHit, "address"), label: "Web address" },
  ]

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Keywords in this article</h2>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Checkbox checked={on} onCheckedChange={(v) => onToggle(v === true)} />
          Highlight
        </label>
      </div>

      {focus ? (
        <div className="flex flex-col gap-2">
          <KeywordRow keyword={focus} hit={focusHit} focus onJump={onJump} />
          {otherTarget && (
            <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft p-2 text-xs">
              <Target className="mt-px size-4 shrink-0 text-warning" aria-hidden />
              <span>
                This keyword already has a page:{" "}
                {otherTarget.href ? (
                  <Link href={otherTarget.href} target={otherTarget.href.startsWith("http") ? "_blank" : undefined} className="font-medium underline underline-offset-2">
                    {otherTarget.label}
                  </Link>
                ) : (
                  <span className="font-medium">{otherTarget.label}</span>
                )}
                . Write about a different question here, and link to that page.
              </span>
            </p>
          )}
          {isTarget && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Target className="size-3.5 shrink-0 text-success" aria-hidden />
              This article is the keyword&apos;s target page.
            </p>
          )}
          {onMakeTarget && (
            <Button type="button" size="sm" variant="outline" className="self-start" title="The one page this keyword is meant for (Rankings → Keywords)" onClick={onMakeTarget}>
              <Target />
              Make this its target page
            </Button>
          )}
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {checklist.map((c) => (
              <li key={c.zone} className={cn("flex items-center gap-1.5", c.ok && "text-muted-foreground")}>
                {c.ok ? (
                  <Check className="size-3.5 shrink-0 text-success" aria-label="Has it" />
                ) : (
                  <span role="img" aria-label="Not there" className="mx-1 size-1.5 shrink-0 rounded-full bg-neutral-dot" />
                )}
                {c.label}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Choose a focus keyword under Details to see where it is used.</p>
      )}

      {found.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-muted-foreground">Other tracked keywords here</h3>
          <ul className="flex flex-col">
            {found.map((k) => (
              <li key={k.id}>
                <KeywordRow keyword={k} hit={byId.get(k.id)} onJump={onJump} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {heavy.length > 0 && (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <CircleAlert className="mt-px size-4 shrink-0 text-warning" aria-hidden />
          <span>
            Used a lot: {heavy.map((k) => `“${k.phrase}”`).join(", ")}. Check it still reads naturally.
          </span>
        </p>
      )}

      {missing.length > 0 && (
        <details className="group text-xs">
          <summary className="flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground">
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
            Not in this article ({missing.length})
          </summary>
          <p className="mt-1.5 text-muted-foreground">Only use one where it fits. Most belong on other pages.</p>
          <ul className="mt-1.5 flex max-h-52 flex-col overflow-y-auto">
            {missing.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate" title={k.phrase}>{k.phrase}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Copy “${k.phrase}”`}
                  onClick={() => void navigator.clipboard.writeText(k.phrase).then(() => toast.success("Copied"), () => toast.error("Couldn't copy."))}
                >
                  <Copy />
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {tracked === 0 && (
        <p className="text-xs text-muted-foreground">
          This client has no tracked keywords yet.{" "}
          <Link href={rankingsHref} className="text-brand hover:underline">
            Add them in Rankings
          </Link>
          .
        </p>
      )}
    </section>
  )
}

function KeywordRow({ keyword, hit, focus = false, onJump }: { keyword: CompiledKeyword; hit: Hit | undefined; focus?: boolean; onJump: (id: string) => void }) {
  const inBody = has(hit, "text") || has(hit, "heading")
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", focus ? "bg-keyword-focus" : hit?.exact ? "bg-keyword" : "border-b-2 border-dotted border-keyword-line")} />
        <span className={cn("truncate", focus && "font-medium")}>{keyword.phrase}</span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{hit ? count(hit) : "Not used"}</span>
    </>
  )
  const row = "flex w-full items-center justify-between gap-2 rounded-md py-1 text-left text-sm"
  if (!inBody) return <div className={row} title={hit ? places(hit) : undefined}>{body}</div>
  return (
    <button type="button" onClick={() => onJump(keyword.id)} title={`${places(hit!)}. Click to go to the next one.`} className={cn(row, "hover:underline")}>
      {body}
    </button>
  )
}

const places = (hit: Hit) =>
  ZONES.filter((z) => hit.zones[z])
    .map((z) => (z === "h1" ? "Title" : ZONE_LABEL[z]))
    .join(", ")

/** One quiet line under a text box: the tracked keywords it contains. */
export function Contains({ keywords, hits, zone }: { keywords: CompiledKeyword[]; hits: Hit[]; zone: Zone }) {
  const names = hits
    .filter((h) => h.zones[zone])
    .map((h) => keywords.find((k) => k.id === h.keywordId)?.phrase)
    .filter((p): p is string => Boolean(p))
  if (!names.length) return null
  return (
    <p className="text-xs text-muted-foreground">
      Contains{" "}
      {names.map((n, i) => (
        <span key={n}>
          {i > 0 && ", "}
          <mark className="kw-mark">{n}</mark>
        </span>
      ))}
    </p>
  )
}
