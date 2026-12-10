"use client"

import { BookMarked, Sparkles } from "@/components/icons"
import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { aiPostVariants, aiWritePost } from "../ai-actions"
import type { PostPlatform } from "../constants"
import { saveSnippet } from "../upgrade-actions"
import { SNIPPET_KIND_LABEL, type SnippetKind } from "../upgrade-constants"
import type { BestTime } from "../queries"
import type { Snippet } from "../upgrade-queries"

/**
 * The quiet helpers of the post composer: saved text and AI drafts. Two small buttons; the
 * AI one is absent when AI isn't set up. Nothing here saves or sends the post.
 */
export function ComposerTools({
  clientId,
  aiReady,
  snippets,
  platforms,
  content,
  onReplace,
  onInsert,
  onVariants,
}: {
  clientId: string
  aiReady: boolean
  snippets: Snippet[]
  /** The platforms of the picked accounts. */
  platforms: PostPlatform[]
  content: string
  /** Replaces the main text. */
  onReplace: (text: string) => void
  /** Adds text at the end of the main text. */
  onInsert: (text: string) => void
  /** Gives each platform its own text. */
  onVariants: (texts: Partial<Record<PostPlatform, string>>) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <SavedText clientId={clientId} snippets={snippets} content={content} onInsert={onInsert} />
      {aiReady && <AiDraft clientId={clientId} platforms={platforms} content={content} onReplace={onReplace} onVariants={onVariants} />}
    </div>
  )
}

const POST_KINDS: SnippetKind[] = ["caption", "hashtags", "signoff", "link"]

function SavedText({ clientId, snippets, content, onInsert }: { clientId: string; snippets: Snippet[]; content: string; onInsert: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  // Shown at once after saving, without waiting for the page to reload its data.
  const [added, setAdded] = useState<Snippet[]>([])
  const list = [...added, ...snippets.filter((s) => !added.some((a) => a.id === s.id))].filter((s) => POST_KINDS.includes(s.kind))

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <BookMarked />
          Saved text
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-[min(92vw,360px)] flex-col gap-3">
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing saved yet. Save a post text, a hashtag group or a sign-off once and reuse it here.</p>
        ) : (
          <ul className="flex max-h-[260px] flex-col gap-1 overflow-y-auto">
            {POST_KINDS.map((k) => {
              const group = list.filter((s) => s.kind === k)
              if (!group.length) return null
              return (
                <li key={k} className="flex flex-col gap-0.5">
                  <span className="px-1 text-xs text-muted-foreground">{SNIPPET_KIND_LABEL[k]}</span>
                  {group.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="flex flex-col rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => {
                        onInsert(s.body)
                        setOpen(false)
                      }}
                    >
                      <span className="font-medium">
                        {s.name}
                        {s.agencyWide && <span className="font-normal text-muted-foreground"> · all clients</span>}
                      </span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{s.body}</span>
                    </button>
                  ))}
                </li>
              )
            })}
          </ul>
        )}
        <form
          className="flex flex-col gap-2 border-t pt-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!content.trim() || !name.trim()) return
            setBusy(true)
            const r = await saveSnippet({ clientId, kind: "caption", name, body: content })
            setBusy(false)
            if (!r.ok) return void toast.error(r.error)
            setAdded((a) => [{ id: r.data.id, kind: "caption", name: name.trim(), body: content, agencyWide: false }, ...a])
            setName("")
            toast.success("Saved for this client")
          }}
        >
          <span className="text-xs text-muted-foreground">Save the text in the box as a template</span>
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Name, e.g. Monday tip" aria-label="Template name" className="h-8" />
            <Button type="submit" size="sm" variant="outline" disabled={busy || !content.trim() || !name.trim()}>
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}

function AiDraft({
  clientId,
  platforms,
  content,
  onReplace,
  onVariants,
}: {
  clientId: string
  platforms: PostPlatform[]
  content: string
  onReplace: (text: string) => void
  onVariants: (texts: Partial<Record<PostPlatform, string>>) => void
}) {
  const [open, setOpen] = useState(false)
  const [brief, setBrief] = useState("")
  const [busy, setBusy] = useState<null | "write" | "adapt">(null)

  const write = async () => {
    setBusy("write")
    const r = await aiWritePost(clientId, { brief, platforms })
    setBusy(null)
    if (!r.ok) return void toast.error(r.error)
    onReplace(r.data.main)
    if (Object.keys(r.data.perPlatform).length) onVariants(r.data.perPlatform)
    setOpen(false)
    toast.success("Draft written. Read it before it goes out.")
  }
  const adapt = async () => {
    setBusy("adapt")
    const r = await aiPostVariants(clientId, { text: content, platforms })
    setBusy(null)
    if (!r.ok) return void toast.error(r.error)
    onVariants(r.data.perPlatform)
    setOpen(false)
    toast.success("Each account now has its own text. Check the tabs.")
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <Sparkles />
          Draft with AI
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-[min(92vw,380px)] flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ai-brief" className="text-sm font-medium">
            What is the post about?
          </label>
          <Textarea id="ai-brief" value={brief} onChange={(e) => setBrief(e.target.value)} rows={3} maxLength={2000} placeholder="e.g. We now open pools from 1 April. Book early, the first weeks fill up fast." />
          <Button type="button" size="sm" disabled={Boolean(busy) || brief.trim().length < 8} onClick={write}>
            {busy === "write" ? "Writing…" : content.trim() ? "Write it (replaces the text)" : "Write it"}
          </Button>
        </div>
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <span className="text-sm font-medium">Already written?</span>
          <Button type="button" size="sm" variant="outline" disabled={Boolean(busy) || content.trim().length < 20 || platforms.length === 0} onClick={adapt}>
            {busy === "adapt" ? "Adapting…" : "Adapt the text for each account"}
          </Button>
          <p className="text-xs text-muted-foreground">
            {platforms.length === 0 ? "Pick the accounts first." : "Keeps the message, fits each platform's length and style."} A draft only: you read it and decide.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  )
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** Up to three suggested times from past results. Clicking one fills the date and time. */
export function BestTimes({ times, today, onPick }: { times: BestTime[]; today: string; onPick: (date: string, time: string) => void }) {
  if (!times.length || !today) return null
  const [y, m, d] = today.split("-").map(Number)
  const base = new Date(Date.UTC(y, m - 1, d))
  const pad = (n: number) => String(n).padStart(2, "0")
  const next = (day: number) => {
    // The next such weekday, never today (a slot today may already have passed).
    const ahead = ((day - base.getUTCDay() + 7) % 7) || 7
    const t = new Date(base.getTime() + ahead * 86_400_000)
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
  }
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <span>Usually works well:</span>
      {times.slice(0, 3).map((t) => (
        <button
          key={`${t.day}-${t.hour}`}
          type="button"
          className="rounded-md border bg-background px-1.5 py-0.5 tabular-nums text-foreground hover:bg-muted"
          onClick={() => onPick(next(t.day), `${pad(t.hour)}:00`)}
        >
          {DAYS[t.day]} {pad(t.hour)}:00
        </button>
      ))}
    </div>
  )
}
