"use client"

import { Command as CommandPrimitive } from "cmdk"
import { Check, Loader2, Search, X } from "@/components/icons"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { HealthDot } from "@/features/clients/components/health-badge"
import type { ClientSearchResult } from "@/features/clients/types"
import { clientHref, findClientSection } from "@/lib/navigation"
import { cn } from "@/lib/utils"
import { useActiveClient, useShell } from "./shell-context"

type SearchState = { query: string; results: ClientSearchResult[]; error: boolean }

/**
 * Opens the sidebar (or the mobile sheet) and focuses the client search.
 * Used by Ctrl/Cmd+K, the header search icon and "Find a client".
 */
export function useOpenClientSearch() {
  const { isMobile, state, setOpen, setOpenMobile } = useSidebar()
  const { setSearchFocusRequested } = useShell()
  return useCallback(() => {
    if (isMobile) setOpenMobile(true)
    else if (state === "collapsed") setOpen(true)
    setSearchFocusRequested(true)
  }, [isMobile, state, setOpen, setOpenMobile, setSearchFocusRequested])
}

/** Ctrl/Cmd+K anywhere in the app focuses the client search. */
export function ClientSearchShortcut() {
  const open = useOpenClientSearch()
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault()
        open()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])
  return null
}

const subscribeNothing = () => () => {}
/**
 * "⌘K" on Apple devices, "Ctrl K" elsewhere. Empty until the browser has
 * loaded, so Windows never shows a flash of the Mac key.
 */
function useShortcutLabel() {
  return useSyncExternalStore(
    subscribeNothing,
    () => (/Mac|iPhone|iPad/i.test(navigator.userAgent) ? "⌘K" : "Ctrl K"),
    () => "",
  )
}

/**
 * Where a picked client opens: the same section you're on (Onboarding stays
 * Onboarding when you switch clients), otherwise the client's overview.
 */
function targetHref(pathname: string, slug: string) {
  const match = /^\/clients\/[^/]+(?:\/([^/?#]+))?/.exec(pathname)
  const segment = match?.[1] ?? ""
  return clientHref(slug, segment && findClientSection(segment) ? segment : "")
}

/**
 * The sidebar's client picker: a search box with the results right under it.
 * Type, then click (or arrow keys + Enter) to open a client. No dialog.
 */
export function ClientSearch() {
  const router = useRouter()
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const { setCurrentClient, searchFocusRequested, setSearchFocusRequested } = useShell()
  const activeClient = useActiveClient()
  const activeName = activeClient?.client?.name
  const openSearch = useOpenClientSearch()
  const shortcut = useShortcutLabel()

  const [query, setQuery] = useState("")
  // The results list shows only while there's something typed (focus alone opens nothing).
  const [open, setOpen] = useState(false)
  // The latest answer, plus every answer this page has seen (so a repeat search is instant).
  const [state, setState] = useState<SearchState | null>(null)
  const [cache, setCache] = useState<Record<string, ClientSearchResult[]>>({})
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const key = query.trim()
  const haveAll = cache[""] !== undefined

  // Fetch matches (debounced; the last request wins). The full list loads in the
  // background as soon as the sidebar mounts, so the first open shows clients at once.
  useEffect(() => {
    if (!open && (key !== "" || haveAll)) return
    const controller = new AbortController()
    const timer = window.setTimeout(
      async () => {
        try {
          const res = await fetch(`/api/clients/search?q=${encodeURIComponent(key)}`, {
            signal: controller.signal,
          })
          if (res.status === 401) {
            // Only interrupt the user when they're actually searching.
            if (!open) return
            const next = `${window.location.pathname}${window.location.search}`
            router.replace(`/login?next=${encodeURIComponent(next)}`)
            return
          }
          if (!res.ok) throw new Error(String(res.status))
          const body = (await res.json()) as { results: ClientSearchResult[] }
          setState({ query: key, results: body.results, error: false })
          setCache((c) => ({ ...c, [key]: body.results }))
        } catch {
          if (!controller.signal.aborted) setState({ query: key, results: [], error: true })
        }
      },
      open ? 120 : 0,
    )
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [key, open, haveAll, router])

  // Ctrl/Cmd+K or "Find a client": focus the box (also right after the mobile sheet opens).
  useEffect(() => {
    if (!searchFocusRequested) return
    const input = inputRef.current
    if (!input) return
    input.focus()
    input.select()
    setSearchFocusRequested(false)
  }, [searchFocusRequested, setSearchFocusRequested])

  // cmdk always renders aria-expanded="true" on its input; say whether the list is really there.
  useLayoutEffect(() => {
    inputRef.current?.setAttribute("aria-expanded", String(open))
  }, [open])

  // Seen this search before: show it now (and refresh quietly). Otherwise keep the
  // previous results on screen, dimmed, until the new ones arrive.
  const cached = cache[key]
  const fresh = state?.query === key
  const results = fresh ? state.results : (cached ?? state?.results ?? [])
  const loading = open && !fresh && cached === undefined
  const failed = fresh && state.error

  function close() {
    setOpen(false)
    setQuery("")
  }

  function select(client: ClientSearchResult) {
    close()
    inputRef.current?.blur()
    if (isMobile) setOpenMobile(false)
    // Show the new client in the sidebar straight away; its page confirms it.
    setCurrentClient(client)
    router.push(targetHref(pathname, client.slug))
  }

  return (
    <div className="flex flex-col gap-1.5">
      {/* Collapsed (icon) sidebar: one button that expands it and focuses the search. */}
      <SidebarMenu className="hidden group-data-[collapsible=icon]:flex">
        <SidebarMenuItem>
          <SidebarMenuButton
            tooltip={shortcut ? `Search clients (${shortcut})` : "Search clients"}
            onClick={openSearch}
          >
            <Search />
            <span>Search clients</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        {activeClient && (
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={activeName ?? "Client overview"}>
              <Link href={clientHref(activeClient.slug)}>
                <ClientInitials name={activeName} />
                <span>{activeName ?? "Client overview"}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )}
      </SidebarMenu>

      <CommandPrimitive
        ref={rootRef}
        shouldFilter={false}
        loop
        label="Search clients"
        className="flex flex-col gap-1 group-data-[collapsible=icon]:hidden"
        onBlur={(e) => {
          // Close when focus leaves the search (not when it moves within it).
          if (!rootRef.current?.contains(e.relatedTarget as Node | null)) close()
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault()
            // First Escape closes the list; the next one clears the box and leaves it.
            if (open) setOpen(false)
            else {
              close()
              inputRef.current?.blur()
            }
          } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open && key) {
            // Closed with Escape but text still there: the arrows bring the list back.
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <div
          className={cn(
            "group/search flex h-9 items-center gap-2 rounded-md border border-sidebar-border bg-background px-2.5 shadow-xs transition-[color,box-shadow]",
            "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
          )}
        >
          {loading ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
          ) : (
            <Search
              className="size-4 shrink-0 text-muted-foreground group-focus-within/search:text-primary"
              aria-hidden
            />
          )}
          <CommandPrimitive.Input
            ref={inputRef}
            value={query}
            onValueChange={(v) => {
              setQuery(v)
              setOpen(v.trim() !== "")
            }}
            placeholder="Search clients…"
            aria-label="Search clients by name, city or website"
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("")
                setOpen(false)
                inputRef.current?.focus()
              }}
              className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            shortcut && (
              <kbd className="pointer-events-none hidden shrink-0 rounded border bg-muted px-1.5 font-sans text-[10px] font-medium text-muted-foreground md:inline-block">
                {shortcut}
              </kbd>
            )
          )}
        </div>

        {open && (
          <CommandPrimitive.List
            // Keep focus in the box while clicking a result.
            onMouseDown={(e) => e.preventDefault()}
            // Exactly five rows tall (5 × h-11 rows + p-1 top and bottom + the 1px
            // border on each side); more matches scroll inside, never the page.
            className="max-h-[calc(5*2.75rem+0.5rem+2px)] overflow-y-auto overscroll-contain rounded-md border border-sidebar-border bg-popover p-1 text-popover-foreground shadow-sm"
          >
            {failed ? (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                Search isn&apos;t working right now. Try again.
              </p>
            ) : !loading && results.length === 0 ? (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                No clients match “{key}”.
              </p>
            ) : (
              <CommandPrimitive.Group
                aria-label="Matching clients"
                aria-busy={loading}
                className="transition-opacity aria-busy:opacity-50"
              >
                {results.length === 0 && loading && (
                  <p className="px-2 py-2 text-xs text-muted-foreground">Searching…</p>
                )}
                {results.map((client) => {
                  const current = client.slug === activeClient?.slug
                  return (
                    <CommandPrimitive.Item
                      key={client.id}
                      value={client.id}
                      onSelect={() => select(client)}
                      // Fixed height (with or without a location line) so five rows fill the list exactly.
                      className="group/row flex h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-sm px-2 text-sm outline-none select-none data-[selected=true]:bg-brand-soft"
                    >
                      <ClientInitials
                        name={client.name}
                        className="group-data-[selected=true]/row:bg-primary group-data-[selected=true]/row:text-primary-foreground"
                      />
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate font-medium">{client.name}</span>
                        {client.location && (
                          <span className="truncate text-xs text-muted-foreground">
                            {client.location}
                          </span>
                        )}
                      </span>
                      {current ? (
                        <Check className="size-4 shrink-0 text-primary" aria-label="Open now" />
                      ) : (
                        <HealthDot health={client.health} />
                      )}
                    </CommandPrimitive.Item>
                  )
                })}
              </CommandPrimitive.Group>
            )}
          </CommandPrimitive.List>
        )}
      </CommandPrimitive>

      {/* The client you're working on. */}
      {activeClient && !open && (
        <Link
          href={clientHref(activeClient.slug)}
          aria-label={activeName ? `${activeName}: open the overview` : "Open the client overview"}
          className="flex items-center gap-2.5 rounded-md border border-primary/30 bg-brand-soft/70 px-2.5 py-2 outline-none group-data-[collapsible=icon]:hidden hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ClientInitials name={activeName} />
          {activeClient.client ? (
            <>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-[13px] font-medium">{activeClient.client.name}</span>
                {activeClient.client.location && (
                  <span className="truncate text-xs text-muted-foreground">
                    {activeClient.client.location}
                  </span>
                )}
              </span>
              <HealthDot health={activeClient.client.health} />
            </>
          ) : (
            // The client's details are still loading (opened by URL).
            <span className="flex min-w-0 flex-1 flex-col gap-1.5" aria-hidden>
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-2.5 w-1/2" />
            </span>
          )}
        </Link>
      )}
    </div>
  )
}

function ClientInitials({ name, className }: { name?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-md bg-brand-soft text-[10px] font-semibold text-brand",
        className,
      )}
    >
      {name?.slice(0, 2).toUpperCase()}
    </span>
  )
}
