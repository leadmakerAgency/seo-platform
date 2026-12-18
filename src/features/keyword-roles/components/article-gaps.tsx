"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Plus } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { saveIdea } from "@/features/content/upgrade-actions"
import type { ArticleGap } from "../queries"

/** Content → Plan: article keywords nobody has written or planned an article for yet. */
export function ArticleGaps({ clientId, month, gaps, onPlanned }: { clientId: string; month: string; gaps: ArticleGap[]; onPlanned: () => void }) {
  const [done, setDone] = useState<Set<string>>(new Set())
  const [pending, startTransition] = useTransition()
  const left = gaps.filter((g) => !done.has(g.id))
  if (!left.length) return null
  const plan = (g: ArticleGap) =>
    startTransition(async () => {
      const r = await saveIdea(clientId, {
        kind: "article",
        title: g.phrase.charAt(0).toUpperCase() + g.phrase.slice(1),
        month,
        plannedOn: null,
        keywordId: g.id,
        assigneeId: null,
        labelId: null,
        note: g.page ? `Supports the ${g.page} page: link to it.` : null,
      })
      if (!r.ok) return void toast.error(r.error)
      setDone((s) => new Set(s).add(g.id))
      toast.success("Added to the plan.")
      onPlanned()
    })
  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <header className="flex flex-col gap-0.5 border-b bg-muted/40 px-4 py-2">
        <h3 className="text-sm font-semibold">Article keywords without an article</h3>
        <p className="text-xs text-muted-foreground">
          Tracked keywords that Google answers with articles. Each needs its own article that links to the service page.
        </p>
      </header>
      <ul className="divide-y">
        {left.slice(0, 20).map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{g.phrase}</span>
            {g.page && <span className="text-xs text-muted-foreground">supports {g.page}</span>}
            <Button size="sm" variant="outline" disabled={pending} onClick={() => plan(g)}>
              <Plus />
              Plan it
            </Button>
          </li>
        ))}
      </ul>
      {left.length > 20 && <p className="px-4 py-2 text-xs text-muted-foreground">And {left.length - 20} more.</p>}
    </section>
  )
}
