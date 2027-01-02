import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { AcceptInviteButton } from "@/features/team/components/accept-invite-button"
import { openInvite } from "@/features/team/actions"
import { findInvite } from "@/features/team/invites"
import { ROLE_LABELS } from "@/lib/roles"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export const metadata: Metadata = { title: "Your invite", robots: { index: false, follow: false } }

/** Where the button in the invite email lands. Nothing is used up until the person presses on. */
export default function InvitePage({ params, searchParams }: PageProps<"/invite/[token]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[200px] w-full" />}>
      <Invite params={params} searchParams={searchParams} />
    </Suspense>
  )
}

async function Invite({ params, searchParams }: Pick<PageProps<"/invite/[token]">, "params" | "searchParams">) {
  const [{ token: raw }, { error }] = await Promise.all([params, searchParams])
  const token = decodeURIComponent(raw)
  const supabase = await createSupabaseServerClient()
  const [member, { data: auth }] = await Promise.all([findInvite(token), supabase.auth.getClaims()])

  if (!member) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-xl font-semibold tracking-tight">This invite doesn&apos;t work any more</h1>
          <p className="text-sm text-muted-foreground">
            It ran out, or a newer one replaced it. Ask the person who invited you to send it again. If you already
            chose a password, sign in.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    )
  }

  const signedInAs = typeof auth?.claims?.email === "string" ? auth.claims.email : null
  const other = signedInAs && signedInAs.toLowerCase() !== member.email.toLowerCase() ? signedInAs : null
  const first = member.full_name.trim().split(/\s+/)[0]
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-semibold tracking-tight">
          {first ? `${first}, you've been invited` : "You've been invited"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Join Shockwave as {ROLE_LABELS[member.role]} with {member.email}. Next, you choose a password.
        </p>
      </div>
      {other && (
        <p className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-sm">
          This browser is signed in as {other}. Continuing signs that account out here. To keep it, open this link in a
          private window.
        </p>
      )}
      <form action={openInvite.bind(null, token)} className="flex flex-col gap-3">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            That didn&apos;t work. Try again in a minute.
          </p>
        )}
        <AcceptInviteButton />
      </form>
    </div>
  )
}
