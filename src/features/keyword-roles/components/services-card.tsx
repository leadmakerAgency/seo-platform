"use client"

import { Plus, Star, X } from "@/components/icons"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { saveClientServices, type ServiceInput } from "../actions"
import { PAGE_TYPE_LABEL } from "../constants"
import type { ServicesCard as Card } from "../queries"

type Row = ServiceInput & { key: string; synonymsText: string }

let seq = 0
const toRow = (r: ServiceInput): Row => ({ ...r, key: `r${seq++}`, synonymsText: r.synonyms.join(", ") })

/**
 * Rankings → Settings: the client's services and cities, which tell each keyword's role which page
 * it belongs on (docs/plans/keyword-roles/00-plan.md, section 6a).
 */
export function ServicesCard({ clientId, card }: { clientId: string; card: Card }) {
  const [rows, setRows] = useState<Row[]>(() => card.rows.map(toRow))
  const [dirty, setDirty] = useState(!card.saved && card.rows.length > 0)
  const [pending, startTransition] = useTransition()

  const update = (key: string, patch: Partial<Row>) => {
    setRows((rs) =>
      rs.map((r) => {
        if (r.key === key) return { ...r, ...patch }
        // One main service and one home city.
        if (patch.is_main && r.kind === rs.find((x) => x.key === key)?.kind) return { ...r, is_main: false }
        return r
      }),
    )
    setDirty(true)
  }
  const missing = card.suggested.filter(
    (s) => !rows.some((r) => r.kind === s.kind && r.name.trim().toLowerCase() === s.name.toLowerCase()),
  )

  const save = () =>
    startTransition(async () => {
      const r = await saveClientServices(
        clientId,
        rows.map(({ kind, name, synonymsText, is_main, page_id }) => ({
          kind,
          name,
          synonyms: synonymsText.split(",").map((s) => s.trim()).filter(Boolean),
          is_main,
          page_id,
        })),
      )
      if (!r.ok) toast.error(r.error)
      else {
        setDirty(false)
        toast.success("Saved. Each keyword's role is worked out again in a moment.")
      }
    })

  return (
    <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[15px] font-semibold">Services and cities</h2>
        <p className="max-w-[72ch] text-sm text-muted-foreground">
          Tells each keyword which page it belongs on: a keyword naming a service goes on that
          service&apos;s page, one naming a served city on that city&apos;s page. The main service and
          the home city belong on the home page.
          {!card.saved && " Filled from the onboarding profile and the search locations until you save."}
        </p>
      </div>

      {(["service", "city"] as const).map((kind) => (
        <div key={kind} className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{kind === "service" ? "Services" : "Cities served"}</h3>
          {rows.filter((r) => r.kind === kind).length === 0 && (
            <p className="text-[13px] text-muted-foreground">None yet.</p>
          )}
          <ul className="flex flex-col gap-2">
            {rows
              .filter((r) => r.kind === kind)
              .map((r) => (
                <li key={r.key} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <button
                    type="button"
                    onClick={() => update(r.key, { is_main: !r.is_main })}
                    aria-pressed={r.is_main}
                    title={kind === "service" ? "Main service (the home page's)" : "Home city"}
                    aria-label={`${kind === "service" ? "Main service" : "Home city"}: ${r.name || "new row"}`}
                    className={cn(
                      "rounded-md p-1.5 hover:bg-muted",
                      r.is_main ? "text-warning" : "text-muted-foreground/50",
                    )}
                  >
                    <Star className={cn("size-4", r.is_main && "fill-current")} />
                  </button>
                  <Input
                    value={r.name}
                    onChange={(e) => update(r.key, { name: e.target.value })}
                    placeholder={kind === "service" ? "Auto insurance" : "Scottsdale"}
                    aria-label={kind === "service" ? "Service" : "City"}
                    maxLength={120}
                  />
                  <Input
                    value={r.synonymsText}
                    onChange={(e) => update(r.key, { synonymsText: e.target.value })}
                    placeholder={kind === "service" ? "Also called: car insurance" : "Also called: Scottsdale AZ"}
                    aria-label={`Other names for ${r.name || "this row"}, separated by commas`}
                  />
                  <Select
                    value={r.page_id ?? "none"}
                    onValueChange={(v) => update(r.key, { page_id: v === "none" ? null : v })}
                  >
                    <SelectTrigger aria-label={`Page for ${r.name || "this row"}`} className="w-full">
                      <SelectValue placeholder="Its page" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No page picked</SelectItem>
                      {card.pages.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.path}
                          {p.type ? ` · ${PAGE_TYPE_LABEL[p.type]}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setRows((rs) => rs.filter((x) => x.key !== r.key))
                      setDirty(true)
                    }}
                    aria-label={`Remove ${r.name || "this row"}`}
                  >
                    <X />
                  </Button>
                </li>
              ))}
          </ul>
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setRows((rs) => [...rs, toRow({ kind, name: "", synonyms: [], is_main: !rs.some((x) => x.kind === kind), page_id: null })])
                setDirty(true)
              }}
            >
              <Plus />
              Add a {kind === "service" ? "service" : "city"}
            </Button>
          </div>
        </div>
      ))}

      {missing.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          From the profile, not on the list: {missing.map((m) => m.name).join(", ")}.{" "}
          <button
            type="button"
            className="text-brand hover:underline"
            onClick={() => {
              setRows((rs) => [...rs, ...missing.map((m) => toRow({ ...m, is_main: false }))])
              setDirty(true)
            }}
          >
            Add them
          </button>
        </p>
      )}

      <div>
        <Button disabled={!dirty || pending} onClick={save}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </section>
  )
}
