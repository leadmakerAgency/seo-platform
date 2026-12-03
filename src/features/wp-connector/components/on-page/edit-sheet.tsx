"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { toast } from "sonner"

import { ArrowUpRight, Bot, CircleAlert, Loader2 } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { updateWpPageSeo } from "../../actions"
import type { SeoValues } from "../../seo-edit"
import type { OnPageChange, OnPageRow } from "../../on-page"
import { getWpPageHistory, suggestWpSeo } from "../../on-page-actions"
import type { SeoFields } from "../../seo-fields"
import type { Suggestion } from "../../seo-suggest"
import { CountChip, descriptionLimits, IssueTags, SerpPreview, titleLimits } from "./bits"
import { HistoryList } from "./history-list"

export type SheetSite = {
  id: string
  homeUrl: string
  /** Fields the SEO plugin has (null: not reported, all shown). */
  supports: string[] | null
  supportsFocus: boolean
}

type Values = {
  title: string
  description: string
  focus_keyword: string
  canonical: string
  noindex: boolean
}

const fromRow = (p: OnPageRow): Values => ({
  title: p.seoTitle ?? "",
  description: p.seoDescription ?? "",
  focus_keyword: p.focusKeyword ?? "",
  canonical: p.canonical ?? "",
  noindex: p.noindex,
})
const fromSite = (v: SeoValues): Values => ({
  title: v.title ?? "",
  description: v.description ?? "",
  focus_keyword: v.focus_keyword ?? "",
  canonical: v.canonical ?? "",
  noindex: v.noindex,
})
const norm = (s: string) => s.replace(/\s+/g, " ").trim()

/** The fields that differ from what the site had, ready to send. */
function changedFields(from: Values, to: Values, has: (f: string) => boolean): SeoFields {
  const out: SeoFields = {}
  for (const f of ["title", "description", "focus_keyword", "canonical"] as const) {
    if (has(f) && norm(from[f]) !== norm(to[f])) out[f] = norm(to[f])
  }
  if (has("noindex") && from.noindex !== to.noindex) out.noindex = to.noindex
  return out
}

export function EditSheet({
  page,
  site,
  keywords,
  canEdit,
  editBlocked,
  onOpenChange,
}: {
  page: OnPageRow | null
  site: SheetSite
  keywords: string[]
  canEdit: boolean
  editBlocked: string | null
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [base, setBase] = useState<Values | null>(page ? fromRow(page) : null)
  const [v, setV] = useState<Values | null>(page ? fromRow(page) : null)
  const [error, setError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<{ current: SeoValues | null; message: string } | null>(
    null,
  )
  const [options, setOptions] = useState<Suggestion[] | null>(null)
  const [aiNote, setAiNote] = useState<string | null>(null)
  const [history, setHistory] = useState<OnPageChange[] | null>(null)
  const [saving, startSave] = useTransition()
  const [suggesting, startSuggest] = useTransition()

  const has = (f: string) => site.supports === null || site.supports.includes(f)
  const writable = canEdit && !editBlocked

  const loadHistory = () => {
    if (!page) return
    void getWpPageHistory(site.id, page.wpId).then((r) => setHistory(r.ok ? r.data.changes : []))
  }

  // The sheet is keyed by page, so its values start fresh; only the history is fetched.
  useEffect(() => {
    if (!page) return
    let live = true
    void getWpPageHistory(site.id, page.wpId).then((r) => {
      if (live) setHistory(r.ok ? r.data.changes : [])
    })
    return () => {
      live = false
    }
  }, [page, site.id])

  if (!page || !v || !base) {
    return (
      <Sheet open={false} onOpenChange={onOpenChange}>
        <SheetContent />
      </Sheet>
    )
  }

  const set = <K extends keyof Values>(k: K, value: Values[K]) =>
    setV((s) => (s ? { ...s, [k]: value } : s))
  const fields = changedFields(base, v, has)
  const dirty = Object.keys(fields).length > 0

  const save = () =>
    startSave(async () => {
      setError(null)
      const r = await updateWpPageSeo(site.id, page.wpId, fields)
      if (!r.ok) {
        setError(r.error)
        return
      }
      if (r.data.status === "conflict") {
        setConflict({ current: r.data.current, message: r.data.message })
        if (r.data.current) setBase(fromSite(r.data.current))
        router.refresh()
        return
      }
      setConflict(null)
      setBase(v)
      toast.success(r.data.changed.length ? "Saved to the site." : "Nothing changed on the site.")
      loadHistory()
      router.refresh()
    })

  const suggest = () =>
    startSuggest(async () => {
      setAiNote(null)
      const r = await suggestWpSeo(site.id, [page.wpId])
      if (!r.ok) {
        setAiNote(r.error)
        return
      }
      const p = r.data.pages[0]
      if (!p || p.error) setAiNote(p?.error ?? "No suggestions came back.")
      setOptions(p?.suggestions ?? [])
      if (p?.keyword && !v.focus_keyword && has("focus_keyword")) set("focus_keyword", p.keyword)
    })

  const listId = `kw-${page.wpId}`

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b">
          <SheetTitle className="pr-8">{page.title || "(no title)"}</SheetTitle>
          <SheetDescription className="flex flex-col gap-2">
            {page.url && (
              <a
                href={page.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 break-all hover:underline"
              >
                {page.url}
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
              </a>
            )}
            <IssueTags issues={page.issues} max={6} />
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-6 p-4">
          {page.seoTemplate && (
            <p className="rounded-md bg-muted p-3 text-[13px] text-muted-foreground">
              The SEO plugin builds this title or description from a template (like %%title%%).
              Saving here replaces the template for this page only.
            </p>
          )}

          {conflict && (
            <div className="flex flex-col gap-2 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm">
              <p className="flex gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <span>{conflict.message} Nothing was changed.</span>
              </p>
              {conflict.current && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setV(fromSite(conflict.current!))}
                  >
                    Use the site&apos;s values
                  </Button>
                  <span className="self-center text-[13px] text-muted-foreground">
                    or keep your text and save again.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-4">
            {has("title") && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-end justify-between gap-2">
                  <Label htmlFor="seo-title">SEO title</Label>
                  <CountChip value={v.title} {...titleLimits} />
                </div>
                <Input
                  id="seo-title"
                  value={v.title}
                  disabled={!writable}
                  maxLength={600}
                  placeholder={page.title}
                  onChange={(e) => set("title", e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Empty: the SEO plugin&apos;s default (usually the page title).
                </p>
              </div>
            )}
            {has("description") && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-end justify-between gap-2">
                  <Label htmlFor="seo-description">Meta description</Label>
                  <CountChip value={v.description} {...descriptionLimits} />
                </div>
                <Textarea
                  id="seo-description"
                  rows={3}
                  value={v.description}
                  disabled={!writable}
                  maxLength={1000}
                  onChange={(e) => set("description", e.target.value)}
                />
              </div>
            )}
            {has("focus_keyword") && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="seo-keyword">Focus keyword</Label>
                <Input
                  id="seo-keyword"
                  value={v.focus_keyword}
                  disabled={!writable}
                  maxLength={200}
                  list={listId}
                  onChange={(e) => set("focus_keyword", e.target.value)}
                />
                <datalist id={listId}>
                  {keywords.map((k) => (
                    <option key={k} value={k} />
                  ))}
                </datalist>
                {keywords.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Suggestions come from the client&apos;s tracked keywords.
                  </p>
                )}
              </div>
            )}
            <details
              className="group rounded-md border px-3 py-2"
              open={Boolean(base.canonical) || base.noindex}
            >
              <summary className="cursor-pointer text-sm font-medium">
                Advanced: canonical and noindex
              </summary>
              <div className="flex flex-col gap-4 pt-3">
                {has("canonical") && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="seo-canonical">Canonical URL</Label>
                    <Input
                      id="seo-canonical"
                      value={v.canonical}
                      disabled={!writable}
                      inputMode="url"
                      placeholder={page.url ?? site.homeUrl}
                      onChange={(e) => set("canonical", e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Only when another page of this site is the main version. Usually empty.
                    </p>
                  </div>
                )}
                {has("noindex") && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 size-4 accent-[var(--primary)]"
                      checked={v.noindex}
                      disabled={!writable}
                      onChange={(e) => set("noindex", e.target.checked)}
                    />
                    <span>
                      <span className="font-medium">Hide from Google (noindex)</span>
                      {v.noindex && !base.noindex && (
                        <span className="block text-[13px] text-danger">
                          Google will drop this page from its results.
                          {page.isFrontPage ? " This is the home page." : ""}
                        </span>
                      )}
                    </span>
                  </label>
                )}
              </div>
            </details>
          </div>

          <SerpPreview
            title={has("title") ? v.title : ""}
            description={v.description}
            url={page.url}
            fallbackTitle={page.title}
          />

          {writable && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" disabled={suggesting} onClick={suggest}>
                  {suggesting ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : (
                    <Bot aria-hidden />
                  )}
                  {suggesting
                    ? "Writing suggestions…"
                    : options
                      ? "Suggest again"
                      : "Suggest with AI"}
                </Button>
                <span className="text-xs text-muted-foreground">
                  Reads the page, then writes three options. Nothing is saved until you click Save.
                </span>
              </div>
              {aiNote && <p className="text-[13px] text-muted-foreground">{aiNote}</p>}
              {options && options.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {options.map((o, i) => (
                    <li key={i} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
                      <p className="font-medium">{o.title}</p>
                      <p className="text-muted-foreground">{o.description}</p>
                      {o.why && <p className="text-xs text-muted-foreground">{o.why}</p>}
                      <div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setV((s) =>
                              s
                                ? {
                                    ...s,
                                    title: has("title") ? o.title : s.title,
                                    description: o.description,
                                  }
                                : s,
                            )
                          }
                        >
                          Use this
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <Button disabled={!writable || !dirty || saving} onClick={save}>
                {saving && <Loader2 className="animate-spin" aria-hidden />}
                {saving ? "Saving…" : "Save to site"}
              </Button>
              <Button variant="ghost" disabled={!dirty || saving} onClick={() => setV(base)}>
                Reset
              </Button>
              {editBlocked && (
                <span className="text-[13px] text-muted-foreground">{editBlocked}</span>
              )}
            </div>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-[15px] font-semibold">History</h3>
            {history === null ? (
              <p className={cn("text-sm text-muted-foreground")}>Loading…</p>
            ) : (
              <HistoryList
                changes={history}
                canUndo={writable}
                onUndone={(restored) => {
                  // The site has the old values again: show them, so the next save starts from there.
                  if (restored) {
                    const back = fromSite({
                      title: (restored.title as string | null) ?? null,
                      description: (restored.description as string | null) ?? null,
                      focus_keyword: (restored.focus_keyword as string | null) ?? null,
                      canonical: (restored.canonical as string | null) ?? null,
                      noindex: restored.noindex === true,
                    })
                    setBase(back)
                    setV(back)
                    setConflict(null)
                  }
                  loadHistory()
                }}
              />
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  )
}
