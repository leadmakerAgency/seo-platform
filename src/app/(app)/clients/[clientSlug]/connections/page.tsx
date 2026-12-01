import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { after } from "next/server"
import { Suspense } from "react"

import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import {
  ConnectionsView,
  ZernioSetupNotice,
} from "@/features/connections/components/connections-view"
import { IntegrationCard } from "@/features/connections/components/integration-card"
import { GitSitesSection } from "@/features/git-sites/components/git-sites-section"
import { getGitSites } from "@/features/git-sites/queries"
import { WpConnectorSection } from "@/features/wp-connector/components/wp-connector-section"
import { getWpDefaultSiteUrl, getWpSites } from "@/features/wp-connector/queries"
import { syncConnection } from "@/features/wp-connector/sync"
import { getConnectionsData, getIntegrationStatus } from "@/features/connections/queries"
import { syncClient, type Db } from "@/features/connections/sync"
import { getCurrentMember } from "@/lib/auth"
import {
  getGoogleReportingEmail,
  hasGitHubApp,
  hasZernioApiKey,
  isWpConnectorEnabled,
} from "@/lib/env.server"
import { findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { createSupabaseServerClient } from "@/lib/supabase/server"

export const metadata: Metadata = { title: "Connections" }

type Props = PageProps<"/clients/[clientSlug]/connections">

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default function ConnectionsPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("connections")!} />
      </Suspense>
      <Suspense fallback={<PageSkeleton />}>
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Content({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug }, search, member] = await Promise.all([
    params,
    searchParams,
    getCurrentMember(),
  ])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()

  const canManage = can(member.role, "connections.manage")
  const isAdmin = can(member.role, "integrations.manage")
  const zernioReady = hasZernioApiKey()
  // The LeadMaker Connector is a pilot (admins only) until WP_CONNECTOR_ENABLED=1.
  const wpPilot = !isWpConnectorEnabled()
  const showWp = !wpPilot || isAdmin
  const [data, gitSites, wpSites, wpDefaultSite] = await Promise.all([
    getConnectionsData(client.id),
    getGitSites(client.id),
    showWp ? getWpSites(client.id) : Promise.resolve([]),
    showWp ? getWpDefaultSiteUrl(client.id) : Promise.resolve(null),
  ])

  // Connector sites: read page changes after the page is sent (at most every 30 minutes).
  const wpConnected = wpSites.filter((s) => s.status === "connected" && s.scopes.includes("content.read"))
  if (canManage && wpConnected.length && hasSupabaseSecretKey()) {
    const admin = createSupabaseAdminClient() as unknown as Db
    after(async () => {
      for (const s of wpConnected) {
        await syncConnection(admin, s.id, { want: "incremental", minGapMs: 30 * 60_000, maxMs: 25_000 }).catch((error) =>
          console.error("[wp-connector] background sync failed", error),
        )
      }
    })
  }

  // Quietly refresh from Zernio after the page is sent when the mirror is old.
  const stale = data.stale
  if (zernioReady && canManage && data.hasProfile && stale) {
    const supabase = (await createSupabaseServerClient()) as unknown as Db
    after(async () => {
      try {
        await syncClient(supabase, client.id, member.id)
      } catch (error) {
        console.error("[zernio] background sync failed", error)
      }
    })
  }

  const wpSection = showWp ? (
    <WpConnectorSection
      clientId={client.id}
      sites={wpSites}
      canManage={canManage}
      nowIso={new Date().toISOString()}
      defaultSiteUrl={wpDefaultSite}
      pilot={wpPilot}
    />
  ) : null

  const gitSection = (
    <GitSitesSection
      clientId={client.id}
      sites={gitSites}
      canManage={canManage}
      appReady={hasGitHubApp()}
      nowIso={new Date().toISOString()}
      result={{ result: one(search.result), site: one(search.site), message: one(search.message)?.slice(0, 300) }}
    />
  )

  return (
    <>
      <PageHeader
        eyebrow={client.name}
        title="Connections"
        description={`The accounts LeadMaker posts to and reads from for ${client.name}. People sign in on Google or Facebook themselves, so we never see or store their passwords.`}
      />

      {!zernioReady ? (
        <>
          <ZernioSetupNotice isAdmin={isAdmin} />
          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-[15px] font-semibold tracking-tight">Website</h2>
              <p className="text-sm text-muted-foreground">
                The client&apos;s website, for SEO edits and publishing blog articles from the
                Content page.
              </p>
            </div>
            <ul aria-label="Website" className="flex flex-col divide-y rounded-lg border bg-card">
              {wpSection}
              {gitSection}
            </ul>
          </section>
        </>
      ) : (
        <ConnectionsView
          clientId={client.id}
          clientName={client.name}
          data={data}
          nowIso={new Date().toISOString()}
          canManage={canManage}
          zernioReady={zernioReady}
          agencyEmail={getGoogleReportingEmail()}
          websiteExtra={
            <>
              {wpSection}
              {gitSection}
            </>
          }
          result={{
            result: one(search.result),
            platform: one(search.platform),
            code: one(search.code),
            message: one(search.message)?.slice(0, 300),
          }}
        />
      )}

      {isAdmin && (
        <Suspense fallback={<Skeleton className="h-[220px] w-full rounded-lg" />}>
          <AdminCard />
        </Suspense>
      )}
    </>
  )
}

async function AdminCard() {
  const status = await getIntegrationStatus()
  return <IntegrationCard status={status} nowIso={new Date().toISOString()} />
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-10">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <Skeleton className="h-12 w-full rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-[150px] rounded-lg lg:col-span-2" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[150px] rounded-lg" />
        ))}
      </div>
    </div>
  )
}
