"use client"

import { useTransition } from "react"
import { toast } from "sonner"

import { Download, RefreshCw } from "@/components/icons"
import { Button } from "@/components/ui/button"

import { refreshZernioCostsAction } from "../actions"

export type CsvRow = Record<string, string | number>

/** Downloads the rows as a CSV file built in the browser (no server round trip). */
export function ExportCsvButton({ rows, filename }: { rows: CsvRow[]; filename: string }) {
  function download() {
    if (!rows.length) return
    const headers = Object.keys(rows[0])
    const esc = (v: string | number) => {
      const s = String(v)
      // Leading = + - @ would run as a formula in a spreadsheet.
      const safe = /^[=+\-@]/.test(s) && typeof v === "string" ? `'${s}` : s
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
    }
    const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h] ?? "")).join(","))].join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <Button variant="outline" size="sm" onClick={download} disabled={!rows.length}>
      <Download />
      Export CSV
    </Button>
  )
}

export function RefreshZernioButton() {
  const [pending, start] = useTransition()
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await refreshZernioCostsAction()
          if (r.ok) toast.success(r.message ?? "Updated")
          else toast.error(r.error)
        })
      }
    >
      <RefreshCw className={pending ? "animate-spin" : undefined} />
      {pending ? "Reading Zernio…" : "Refresh Zernio costs"}
    </Button>
  )
}
