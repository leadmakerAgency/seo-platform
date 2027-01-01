"use client"

import { Button } from "@/components/ui/button"

/** Prints the page in light colours, also when the app is dark: paper has no dark background. */
export function PrintButton() {
  return (
    <Button
      variant="outline"
      onClick={() => {
        const root = document.documentElement
        const dark = root.classList.contains("dark")
        root.classList.remove("dark")
        window.print()
        if (dark) root.classList.add("dark")
      }}
    >
      Print
    </Button>
  )
}
