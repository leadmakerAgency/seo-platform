import type { ReactNode } from "react"

/** The customer's review pages: the business's page, single column, big touch targets. */
export function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-4 pt-10 pb-16 sm:pt-16">
        {children}
      </main>
      <p className="pb-6 text-center text-xs text-muted-foreground">Review requests by LeadMaker</p>
    </div>
  )
}

export function LinkGone() {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-6">
      <h1 className="font-heading text-xl font-semibold tracking-tight">
        This link isn&apos;t active
      </h1>
      <p className="text-[15px] text-muted-foreground">
        It may have been mistyped. If the business sent it to you, ask them for a new one.
      </p>
    </div>
  )
}
