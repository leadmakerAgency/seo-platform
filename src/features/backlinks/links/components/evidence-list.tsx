import { Check, X } from "@/components/icons"
import type { Evidence } from "../page-check"

/** The answers of the posting tests: yes, no, or "couldn't tell". */
export function EvidenceList({ items }: { items: Evidence[] }) {
  if (items.length === 0) return null
  return (
    <ul className="flex flex-col gap-1">
      {items.map((e) => (
        <li key={e.test} className="flex items-start gap-2">
          {e.ok === false ? (
            <X className="mt-0.5 size-4 shrink-0 text-danger" aria-label="No" />
          ) : e.ok ? (
            <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Yes" />
          ) : (
            <span className="w-4 shrink-0 text-center text-muted-foreground" aria-hidden>
              –
            </span>
          )}
          <span>{e.note}</span>
        </li>
      ))}
    </ul>
  )
}
