"use client"

import { CircleCheck } from "@/components/icons"
import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { PortalArticle, PortalContent, PortalPost } from "../portal"
import { decideOnContent } from "../portal-actions"

/**
 * "Content to approve" on the client's private LeadMaker link. Large type, plain words, two
 * buttons per item and "Approve all" on top. Client-written text here is only ever sent to the
 * token-checked database function.
 */

const PLATFORM: Record<string, string> = {
  googlebusiness: "Google Business Profile",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  tiktok: "TikTok",
  pinterest: "Pinterest",
  threads: "Threads",
}

type Item = PortalPost | PortalArticle

export function PortalContentSection({ token, data }: { token: string; data: PortalContent }) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const all: Item[] = [...data.posts, ...data.articles]
  const waiting = all.filter((i) => i.approval === "pending")
  const answered = all.filter((i) => i.approval !== "pending")
  if (all.length === 0) return null

  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: data.timezone }).format(new Date(iso))
      : null

  const decide = async (items: Item[], decision: "approved" | "changes_requested", note: string | null) => {
    setBusy(true)
    let failed: string | null = null
    for (const i of items) {
      const r = await decideOnContent({ token, kind: i.kind, id: i.id, decision, note, name: name || null })
      if (!r.ok) failed = r.error
    }
    setBusy(false)
    if (failed) toast.error(failed)
    else toast.success(decision === "approved" ? "Approved. Thank you!" : "Thanks, we'll change it and send it again.")
    return !failed
  }

  return (
    <section className="flex flex-col gap-5" aria-labelledby="content-approval">
      <div className="flex flex-col gap-1.5">
        <h2 id="content-approval" className="text-xl font-semibold tracking-tight">
          Content to approve
        </h2>
        <p className="text-[15px] text-muted-foreground">
          {waiting.length === 0
            ? "Nothing is waiting for you. Thank you!"
            : `${waiting.length === 1 ? "1 item is" : `${waiting.length} items are`} waiting for your OK. Nothing goes out until you approve it.`}
        </p>
      </div>

      {waiting.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="approver-name" className="text-sm font-normal text-muted-foreground">
              Your name (optional)
            </Label>
            <Input id="approver-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className="h-11 w-[240px] text-base" />
          </div>
          {waiting.length > 1 && (
            <Button size="lg" disabled={busy} onClick={() => void decide(waiting, "approved", null)}>
              <CircleCheck />
              Approve all {waiting.length}
            </Button>
          )}
        </div>
      )}

      <ol className="flex flex-col gap-4">
        {waiting.map((i) => (
          <li key={`${i.kind}-${i.id}`}>
            <Card item={i} when={when(i.when)} busy={busy} onDecide={(decision, note) => decide([i], decision, note)} />
          </li>
        ))}
      </ol>

      {answered.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">Your recent answers</h3>
          <ul className="flex flex-col divide-y rounded-lg border bg-card">
            {answered.map((i) => (
              <li key={`${i.kind}-${i.id}`} className="flex flex-col gap-0.5 px-4 py-3 text-sm">
                <span className="font-medium">{i.kind === "article" ? i.title || "Article" : i.text.slice(0, 90) || "Post"}</span>
                <span className={i.approval === "approved" ? "text-success" : "text-warning"}>
                  {i.approval === "approved" ? "Approved" : "You asked for changes"}
                  {i.by ? ` · ${i.by}` : ""}
                </span>
                {i.note && <span className="text-muted-foreground">“{i.note}”</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function Card({ item, when, busy, onDecide }: { item: Item; when: string | null; busy: boolean; onDecide: (decision: "approved" | "changes_requested", note: string | null) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState("")
  const [full, setFull] = useState(false)
  return (
    <article className="flex flex-col gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {item.kind === "article" ? "Blog article" : `Post for ${[...new Set(item.accounts.map((a) => PLATFORM[a.platform] ?? a.platform))].join(", ") || "social media"}`}
          {when ? ` · planned for ${when}` : ""}
        </p>
        {item.kind === "article" && <h3 className="text-lg font-semibold tracking-tight">{item.title}</h3>}
      </header>

      {item.kind === "post" ? (
        <>
          <p className="text-[15px] leading-6 break-words whitespace-pre-wrap">{item.text || "(no text, only the picture)"}</p>
          {item.accounts
            .filter((a) => a.text && a.text !== item.text)
            .map((a) => (
              <div key={`${a.platform}-${a.name}`} className="flex flex-col gap-1 rounded-md border bg-background p-3">
                <span className="text-xs text-muted-foreground">On {PLATFORM[a.platform] ?? a.platform} it reads:</span>
                <p className="text-sm break-words whitespace-pre-wrap">{a.text}</p>
              </div>
            ))}
          {item.accounts
            .filter((a) => a.offer)
            .map((a) => (
              <p key={`offer-${a.platform}-${a.name}`} className="text-sm font-medium">
                {a.offer}
              </p>
            ))}
          {item.images.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {item.images.map((m) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={m.url} src={m.url} alt={m.alt ?? ""} className="aspect-square w-full rounded-md border object-cover" />
              ))}
            </div>
          )}
          {item.moreFiles > 0 && <p className="text-sm text-muted-foreground">Plus {item.moreFiles} more {item.moreFiles === 1 ? "file" : "files"} (video or document).</p>}
        </>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {item.image && <img src={item.image} alt="" className="max-h-[240px] w-full rounded-md border object-cover" />}
          {full ? (
            <div className="article-body text-[15px] leading-6" dangerouslySetInnerHTML={{ __html: item.html }} />
          ) : (
            <p className="text-[15px] leading-6 text-muted-foreground">{item.excerpt || "Open the article to read it before you approve."}</p>
          )}
          <button type="button" className="w-fit text-sm underline underline-offset-2" onClick={() => setFull((v) => !v)}>
            {full ? "Hide the article" : `Read the article (${item.words.toLocaleString("en-US")} words)`}
          </button>
        </>
      )}

      {asking ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (note.trim() && (await onDecide("changes_requested", note))) setAsking(false)
          }}
        >
          <Label htmlFor={`note-${item.id}`}>What should we change?</Label>
          <Textarea id={`note-${item.id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={2000} autoFocus className="text-base" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg" disabled={busy || !note.trim()}>
              Send
            </Button>
            <Button type="button" size="lg" variant="ghost" onClick={() => setAsking(false)}>
              Back
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={busy} onClick={() => void onDecide("approved", null)}>
            <CircleCheck />
            Approve
          </Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={() => setAsking(true)}>
            Ask for changes
          </Button>
        </div>
      )}
    </article>
  )
}
