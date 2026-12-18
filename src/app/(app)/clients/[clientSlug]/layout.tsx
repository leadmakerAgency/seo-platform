import { notFound } from "next/navigation"
import { Suspense } from "react"

import { SetCurrentClient } from "@/components/layout/shell-context"
import { BeingDeletedBanner } from "@/features/clients/components/being-deleted-banner"
import { getClientBySlug, getDeleteRequest } from "@/features/clients/queries"
import { clientUsesWordPress } from "@/features/wp-connector/queries"

/** Loads the client once and tells the shell which client is open. */
export default function ClientLayout({ children, params }: LayoutProps<"/clients/[clientSlug]">) {
  return (
    <>
      <Suspense fallback={null}>
        <CurrentClient params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <DeleteBanner params={params} />
      </Suspense>
      {children}
    </>
  )
}

async function CurrentClient({ params }: { params: Promise<{ clientSlug: string }> }) {
  const { clientSlug } = await params
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()
  const hasWordPress = await clientUsesWordPress(client.id)
  return (
    <SetCurrentClient
      client={{
        id: client.id,
        slug: client.slug,
        name: client.name,
        location: client.location,
        health: client.health,
        avatarPath: client.avatar_path,
        hasWordPress,
      }}
    />
  )
}

/** Admins only can still open a client being deleted: say so on every page, with Restore. */
async function DeleteBanner({ params }: { params: Promise<{ clientSlug: string }> }) {
  const { clientSlug } = await params
  const client = await getClientBySlug(clientSlug)
  if (!client?.delete_after) return null
  const request = await getDeleteRequest(client.id)
  const deleteAfter = request?.delete_after ?? client.delete_after
  const started = request ? request.started : true
  return (
    <div className="mb-6">
      <BeingDeletedBanner
        clientId={client.id}
        name={client.name}
        deleteAfter={deleteAfter}
        started={started}
        error={request?.status === "failed" ? request.last_error : null}
      />
    </div>
  )
}
