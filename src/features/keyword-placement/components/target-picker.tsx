"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Target } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { loadTargetChoices, setKeywordTarget, type TargetChoice, type TargetInput } from "../actions"

/** Chooses the one page a keyword is meant for: a page of the site, an article, or a planned address. */
export function TargetPicker({
  clientId,
  keywordId,
  current,
  onSaved,
}: {
  clientId: string
  keywordId: string
  /** The page or article chosen now. */
  current: string | null
  onSaved?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<TargetChoice[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [pending, start] = useTransition()

  async function load() {
    setError(null)
    const r = await loadTargetChoices(clientId, keywordId)
    if (r.ok) setChoices(r.data ?? [])
    else setError(r.error)
  }
  function save(target: TargetInput, done: string) {
    start(async () => {
      const r = await setKeywordTarget(keywordId, target)
      if (!r.ok) return void toast.error(r.error)
      toast.success(done)
      setOpen(false)
      setQuery("")
      onSaved?.()
    })
  }
  const typed = query.trim()
  const looksLikeUrl = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(typed)

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o && choices === null) void load()
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={pending}>
          <Target />
          {pending ? "Saving…" : current ? "Change target page" : "Set target page"}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(420px,calc(100vw-2rem))] p-0" align="start">
        <Command>
          <CommandInput value={query} onValueChange={setQuery} placeholder="Find a page, or paste an address" />
          <CommandList className="max-h-72">
            {error ? (
              <p className="p-3 text-sm text-destructive">{error}</p>
            ) : choices === null ? (
              <p className="p-3 text-sm text-muted-foreground">Loading the site&apos;s pages…</p>
            ) : (
              <>
                {!looksLikeUrl && (
                  <CommandEmpty className="px-3 py-4 text-left text-sm text-muted-foreground">
                    No page matches. Paste a full address to plan a page that doesn&apos;t exist yet.
                  </CommandEmpty>
                )}
                {(["fits", "page", "article"] as const).map((group) => {
                  const fitting = choices.some((c) => c.fits) && choices.some((c) => !c.fits)
                  const list = choices.filter((c) =>
                    group === "fits" ? fitting && c.fits : c.kind === group && !(fitting && c.fits),
                  )
                  if (!list.length) return null
                  return (
                    <CommandGroup
                      key={group}
                      heading={group === "fits" ? "Fit where this keyword belongs" : group === "page" ? (fitting ? "Other pages on the site" : "Pages on the site") : "Articles in the app"}
                    >
                      {list.map((c) => (
                        <CommandItem
                          key={c.id}
                          value={`${c.title} ${c.detail} ${c.id}`}
                          data-checked={c.id === current}
                          onSelect={() => save(c.kind === "page" ? { pageId: c.id } : { articleId: c.id }, "Target page saved")}
                        >
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate">{c.title}</span>
                            <span className="truncate text-xs text-muted-foreground">{c.detail}</span>
                          </span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )
                })}
              </>
            )}
          </CommandList>
        </Command>
        {(looksLikeUrl || current) && (
          <div className="flex flex-wrap gap-2 border-t p-2">
            {looksLikeUrl && (
              <Button type="button" size="sm" disabled={pending} onClick={() => save({ url: typed }, "Target page saved")}>
                Use this address
              </Button>
            )}
            {current && (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => save(null, "Target page cleared")}>
                Clear the target page
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
