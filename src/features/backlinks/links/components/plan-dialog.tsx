"use client"

import { TriangleAlert } from "@/components/icons"
import { useMemo, useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { MemberOption } from "../../manual/queries"
import { formatPlainDay } from "../../manual/components/bits"
import { planWeeklyPosts } from "../actions"
import { POST_TYPE_LABELS } from "../constants"
import { planWeek, type SharePage } from "../plan"
import type { WeeklyPost, WeeklySite } from "../queries"
import { weekLabel } from "../week"

const NONE = "__none"
const MAX = 20

/** "Plan this week": shows the lines it would add, then adds them in one go. Any line can be changed after. */
export function PlanDialog({
  clientId,
  week,
  today,
  posts,
  sites,
  pages,
  website,
  members,
  who,
  target,
  onClose,
}: {
  clientId: string
  week: string
  today: string
  posts: WeeklyPost[]
  sites: WeeklySite[]
  pages: SharePage[]
  website: string | null
  members: MemberOption[]
  /** Who usually does this client's posts. */
  who: string | null
  /** The client's weekly number; 0 when it isn't set. */
  target: number
  onClose: () => void
}) {
  const have = posts.filter((p) => p.weekStart === week && p.status !== "skipped" && p.status !== "gone").length
  const [count, setCount] = useState(String(Math.min(MAX, Math.max(1, (target || 5) - have))))
  const [person, setPerson] = useState(who ?? NONE)
  const [pending, startTransition] = useTransition()
  const want = Math.min(MAX, Math.max(0, Math.floor(Number(count)) || 0))
  const plan = useMemo(
    () => planWeek({ sites, posts, pages, website, week, today, want }),
    [sites, posts, pages, website, week, today, want],
  )
  const n = plan.lines.length

  function add() {
    startTransition(async () => {
      const r = await planWeeklyPosts(
        clientId,
        week,
        plan.lines.map((l) => ({
          siteId: l.siteId,
          type: l.type,
          title: l.title,
          articleId: l.articleId,
          mediaId: l.mediaId,
          targetUrl: l.targetUrl ?? "",
          assignedTo: person === NONE ? null : person,
          dueOn: l.dueOn,
        })),
      )
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(`Added ${r.data.added} ${r.data.added === 1 ? "post" : "posts"} to the week.`)
      onClose()
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Plan the week of {weekLabel(week)}</DialogTitle>
          <DialogDescription>
            Takes the sites that waited longest, mixes the kinds of post, and shares what wasn&apos;t shared lately.
            {have > 0 && ` ${have} ${have === 1 ? "post is" : "posts are"} already on the list.`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="plan-count">Posts to add</FieldLabel>
              <Input
                id="plan-count"
                type="number"
                min={1}
                max={MAX}
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="plan-who">Who does them</FieldLabel>
              <Select value={person} onValueChange={setPerson}>
                <SelectTrigger id="plan-who" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Nobody yet</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {want > 0 && plan.missing > 0 && (
            <div className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning">
              <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
              <p>
                <span className="font-medium">
                  Add {plan.missing} more on-topic {plan.missing === 1 ? "site" : "sites"} to reach {want}.
                </span>{" "}
                {plan.general > 0
                  ? `${plan.general} general ${plan.general === 1 ? "site is" : "sites are"} free, but at least 60% of the week must be on sites about the client's subject.`
                  : plan.resting > 0
                    ? `${plan.resting} ${plan.resting === 1 ? "site is" : "sites are"} already used this week or posted on too recently.`
                    : "Every free site is in this plan once."}
              </p>
            </div>
          )}

          {n > 0 && (
            <ul className="divide-y rounded-lg border">
              {plan.lines.map((l) => (
                <li key={`${l.siteId}-${l.title}`} className="flex flex-col gap-0.5 px-3 py-2">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium">{l.siteName}</span>
                    <span className="text-xs text-muted-foreground">
                      {POST_TYPE_LABELS[l.type]} · {formatPlainDay(l.dueOn)}
                    </span>
                  </span>
                  <span className="text-[13px] text-muted-foreground">
                    {l.title || "Nothing published to share yet, so write what to post after adding it"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={add} disabled={pending || n === 0}>
            {pending ? "Adding…" : n === 0 ? "Nothing to add" : `Add ${n} ${n === 1 ? "post" : "posts"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
