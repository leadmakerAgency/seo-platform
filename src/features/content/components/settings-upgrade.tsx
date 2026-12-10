"use client"

import { Plus, Trash2 } from "@/components/icons"
import { useRouter } from "next/navigation"
import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import type { ContentSettings } from "../queries"
import { archiveLabel, deleteSnippet, saveLabel, saveSnippet, saveUpgradeSettings, type UpgradeSettingsInput } from "../upgrade-actions"
import { APPROVAL_MODE_LABEL, LABEL_SLOTS, labelDotStyle, SNIPPET_KIND_LABEL, SNIPPET_KINDS, type SnippetKind } from "../upgrade-constants"
import type { Label as ContentLabel, Snippet } from "../upgrade-queries"
import { useConfirm } from "./confirm"

/**
 * The upgrade's settings, under the existing Content settings: client approval, the client's
 * voice for AI drafts, tracking tags on links, labels and saved text. Admins and account
 * managers save the first three; writers can manage labels and this client's saved text.
 */
export function SettingsUpgrade({
  clientId,
  settings,
  labels,
  snippets,
  canEdit,
  canWrite,
  aiReady,
  clientSite,
}: {
  clientId: string
  settings: ContentSettings
  labels: ContentLabel[]
  snippets: Snippet[]
  /** Admins and account managers. */
  canEdit: boolean
  /** Writers and up. */
  canWrite: boolean
  aiReady: boolean
  /** The client's website host ("acmepools.com"), or null when none is on file. */
  clientSite: string | null
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [busy, setBusy] = useState(false)
  const save = async (input: UpgradeSettingsInput, done = "Saved") => {
    setBusy(true)
    const r = await saveUpgradeSettings(clientId, input)
    setBusy(false)
    if (!r.ok) return void toast.error(r.error)
    toast.success(done)
    startTransition(() => router.refresh())
  }

  const [voice, setVoice] = useState(settings.voice ?? "")
  const [avoid, setAvoid] = useState(settings.voiceAvoid ?? "")
  const [campaign, setCampaign] = useState(settings.utmCampaign ?? "")

  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Client approval"
        description="The client approves through their private LeadMaker link, with no login. Off means nothing about approval shows anywhere."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Posts">
            <ModeSelect value={settings.approvalPosts} disabled={!canEdit || busy} onChange={(v) => void save({ approvalPosts: v })} />
          </Field>
          <Field label="Articles">
            <ModeSelect value={settings.approvalArticles} disabled={!canEdit || busy} onChange={(v) => void save({ approvalArticles: v })} />
          </Field>
          <Field label="If the client doesn't answer in time">
            <Select value={settings.approvalOverdue} disabled={!canEdit || busy} onValueChange={(v) => void save({ approvalOverdue: v as "hold" | "publish" })}>
              <SelectTrigger aria-label="If the client doesn't answer in time">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hold">Hold the post and tell us</SelectItem>
                <SelectItem value="publish">Publish it anyway</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          <li>
            <b>When we ask:</b> posts can still be scheduled without the client. <b>Always:</b> nothing goes out until the client (or an admin or account manager in their place) approves it.
          </li>
          <li>An approved post goes out by itself at its time. Approved articles wait for you to schedule or publish them.</li>
          <li>&quot;Publish it anyway&quot; only applies to posts, and only use it when the client agreed to it in writing.</li>
        </ul>
      </Section>

      {aiReady && (
        <Section title="Voice for AI drafts" description="Used when Claude drafts posts and articles for this client. Drafts are always read by a person first.">
          <Field label="How this client sounds">
            <Textarea value={voice} onChange={(e) => setVoice(e.target.value)} rows={3} maxLength={1000} disabled={!canEdit} placeholder="e.g. Friendly and down to earth, short sentences, a family business since 1998. Speaks to home owners, never technical." />
          </Field>
          <Field label="Words and claims to avoid">
            <Input value={avoid} onChange={(e) => setAvoid(e.target.value)} maxLength={300} disabled={!canEdit} placeholder="e.g. cheap, best in town, guaranteed" />
          </Field>
          {canEdit && (
            <Button size="sm" className="w-fit" disabled={busy || (voice === (settings.voice ?? "") && avoid === (settings.voiceAvoid ?? ""))} onClick={() => void save({ voice, voiceAvoid: avoid })}>
              Save voice
            </Button>
          )}
        </Section>
      )}

      <Section
        title="Tracking tags on links"
        description={
          clientSite
            ? `Adds utm_source, utm_medium and utm_campaign to links pointing at ${clientSite} when a post is sent, so the client's analytics show which platform a visit came from. Other links are never changed.`
            : "Needs the client's website on their profile. Then links to it can carry tags that show which platform a visit came from."
        }
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Add tags">
            <Select value={settings.utmEnabled ? "on" : "off"} disabled={!canEdit || busy || !clientSite} onValueChange={(v) => void save({ utmEnabled: v === "on" })}>
              <SelectTrigger className="w-[120px]" aria-label="Add tracking tags">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">Off</SelectItem>
                <SelectItem value="on">On</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Campaign name">
            <Input value={campaign} onChange={(e) => setCampaign(e.target.value.replace(/[^A-Za-z0-9_-]/g, ""))} maxLength={60} disabled={!canEdit || !clientSite} placeholder="social" className="w-[200px]" />
          </Field>
          {canEdit && (
            <Button size="sm" variant="outline" disabled={busy || campaign === (settings.utmCampaign ?? "")} onClick={() => void save({ utmCampaign: campaign })}>
              Save name
            </Button>
          )}
        </div>
      </Section>

      <Labels clientId={clientId} labels={labels} canWrite={canWrite} />
      <SavedTexts clientId={clientId} snippets={snippets} canWrite={canWrite} canEdit={canEdit} />
    </div>
  )
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  )
}

function ModeSelect({ value, disabled, onChange }: { value: "off" | "optional" | "required"; disabled: boolean; onChange: (v: "off" | "optional" | "required") => void }) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(v) => onChange(v as "off" | "optional" | "required")}>
      <SelectTrigger aria-label="Approval">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(["off", "optional", "required"] as const).map((m) => (
          <SelectItem key={m} value={m}>
            {APPROVAL_MODE_LABEL[m]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Labels({ clientId, labels, canWrite }: { clientId: string; labels: ContentLabel[]; canWrite: boolean }) {
  const router = useRouter()
  const confirm = useConfirm()
  const [name, setName] = useState("")
  const [slot, setSlot] = useState<number>((labels.length % 8) + 1)
  const [busy, setBusy] = useState(false)
  return (
    <Section title="Labels" description="Content pillars or campaigns, such as Tips, Offers or Team. They colour the plan and filter the lists.">
      {labels.length === 0 ? (
        <p className="text-sm text-muted-foreground">No labels yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {labels.map((l) => (
            <li key={l.id} className="flex items-center gap-2 rounded-md border bg-background py-1 pr-1 pl-2.5 text-sm">
              <span className="size-2 rounded-full" style={labelDotStyle(l.slot)} aria-hidden />
              {l.name}
              {canWrite && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6"
                  aria-label={`Remove the label ${l.name}`}
                  disabled={busy}
                  onClick={async () => {
                    const yes = await confirm({ title: `Remove the label “${l.name}”?`, description: "Posts, articles and ideas that carry it keep everything else and just lose the label.", action: "Remove label", danger: true })
                    if (!yes) return
                    setBusy(true)
                    const r = await archiveLabel(l.id)
                    setBusy(false)
                    if (!r.ok) return void toast.error(r.error)
                    router.refresh()
                  }}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim()) return
            setBusy(true)
            const r = await saveLabel(clientId, { name, slot })
            setBusy(false)
            if (!r.ok) return void toast.error(r.error)
            setName("")
            setSlot((s) => (s % 8) + 1)
            router.refresh()
          }}
        >
          <Field label="New label">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Tips" className="w-[200px]" />
          </Field>
          <div role="radiogroup" aria-label="Colour" className="flex h-9 items-center gap-1">
            {LABEL_SLOTS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={slot === n}
                aria-label={`Colour ${n}`}
                onClick={() => setSlot(n)}
                className={cn("grid size-6 place-items-center rounded-full border", slot === n ? "border-foreground" : "border-transparent")}
              >
                <span className="size-3.5 rounded-full" style={labelDotStyle(n)} />
              </button>
            ))}
          </div>
          <Button type="submit" variant="outline" disabled={busy || !name.trim()}>
            <Plus />
            Add label
          </Button>
        </form>
      )}
    </Section>
  )
}

function SavedTexts({ clientId, snippets, canWrite, canEdit }: { clientId: string; snippets: Snippet[]; canWrite: boolean; canEdit: boolean }) {
  const router = useRouter()
  const confirm = useConfirm()
  const [kind, setKind] = useState<SnippetKind>("hashtags")
  const [name, setName] = useState("")
  const [body, setBody] = useState("")
  const [scope, setScope] = useState<"client" | "agency">("client")
  const [busy, setBusy] = useState(false)
  return (
    <Section title="Saved text" description="Post templates, hashtag groups, sign-offs, links and article outlines, picked from “Saved text” while writing.">
      {snippets.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing saved yet.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {snippets.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {s.name}
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {SNIPPET_KIND_LABEL[s.kind]}
                    {s.agencyWide ? " · all clients" : ""}
                  </span>
                </span>
                <span className="line-clamp-2 text-xs break-words whitespace-pre-wrap text-muted-foreground">{s.body}</span>
              </span>
              {(s.agencyWide ? canEdit : canWrite) && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={`Delete ${s.name}`}
                  disabled={busy}
                  onClick={async () => {
                    const yes = await confirm({ title: `Delete “${s.name}”?`, description: s.agencyWide ? "It disappears for every client." : "Posts already written with it keep their text.", action: "Delete", danger: true })
                    if (!yes) return
                    setBusy(true)
                    const r = await deleteSnippet(s.id)
                    setBusy(false)
                    if (!r.ok) return void toast.error(r.error)
                    router.refresh()
                  }}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form
          className="flex flex-col gap-2 border-t pt-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim() || !body.trim()) return
            setBusy(true)
            const r = await saveSnippet({ clientId: scope === "agency" ? null : clientId, kind, name, body })
            setBusy(false)
            if (!r.ok) return void toast.error(r.error)
            setName("")
            setBody("")
            toast.success("Saved")
            router.refresh()
          }}
        >
          <div className="flex flex-wrap gap-2">
            <Select value={kind} onValueChange={(v) => setKind(v as SnippetKind)}>
              <SelectTrigger className="w-[170px]" aria-label="Kind of text">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SNIPPET_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {SNIPPET_KIND_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Name" aria-label="Name" className="min-w-[180px] flex-1" />
            {canEdit && (
              <Select value={scope} onValueChange={(v) => setScope(v as "client" | "agency")}>
                <SelectTrigger className="w-[170px]" aria-label="Who it is for">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="client">This client only</SelectItem>
                  <SelectItem value="agency">All clients</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={5000} placeholder={kind === "hashtags" ? "#poolcare #phoenix #summer" : "The text to reuse"} aria-label="Text" />
          <Button type="submit" variant="outline" className="w-fit" disabled={busy || !name.trim() || !body.trim()}>
            <Plus />
            Save text
          </Button>
        </form>
      )}
    </Section>
  )
}
