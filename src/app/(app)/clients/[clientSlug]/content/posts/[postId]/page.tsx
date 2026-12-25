import { ArrowLeft } from "@/components/icons"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { after } from "next/server"
import { Suspense } from "react"

import { StatusTag } from "@/components/common/status"
import { AccessGuard } from "@/components/layout/access-guard"
import { PageHeader } from "@/components/layout/page-header"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import { ConfirmProvider } from "@/features/content/components/confirm"
import { ItemPanels } from "@/features/content/components/item-panels"
import { PostWorkspace } from "@/features/content/components/post-editor"
import { postTitle } from "@/features/content/components/views"
import { EDITABLE_STATUSES, STATUS_META } from "@/features/content/constants"
import { needsCheck, RECHECK_OPEN_MS } from "@/features/content/in-flight"
import { getContentBase, getEvents, getMedia, getPost } from "@/features/content/queries"
import { checkInFlight } from "@/features/content/server"
import { getRemovedLinks } from "@/features/content/site-sync/queries"
import { zoneLabel } from "@/features/content/time"
import { getComments, getContentTeam, getLabels, getMetrics, getSnippets, getVersions } from "@/features/content/upgrade-queries"
import { hasAnthropicKey, hasZernioApiKey } from "@/lib/env.server"
import type { Db } from "@/features/connections/sync"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import { OverviewRefresher } from "@/features/overview/components/overview-refresher"
import { getCurrentMember } from "@/lib/auth"
import { clientHref, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"

export const metadata: Metadata = { title: "Post" }

type Props = PageProps<"/clients/[clientSlug]/content/posts/[postId]">

export default function PostPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("content")!} />
      </Suspense>
      <Suspense fallback={<PostSkeleton />}>
        <Body params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Body({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ clientSlug, postId }, search, member] = await Promise.all([params, searchParams, getCurrentMember()])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()
  const isNew = postId === "new"
  const canWrite = can(member.role, "content.write")
  if (isNew && !canWrite) notFound()

  const [post, base, media, events, labels, team, snippets, comments, versions, metrics, removedLinks] = await Promise.all([
    isNew ? Promise.resolve(null) : getPost(client.id, postId),
    getContentBase(client.id),
    getMedia(client.id),
    isNew ? Promise.resolve([]) : getEvents("post", postId),
    getLabels(client.id),
    getContentTeam(),
    getSnippets(client.id),
    isNew ? Promise.resolve([]) : getComments("post", postId),
    isNew ? Promise.resolve([]) : getVersions("post", postId),
    isNew ? Promise.resolve(new Map()) : getMetrics([postId]),
    getRemovedLinks(client.id),
  ])
  if (!isNew && !post) notFound()
  const nowIso = new Date().toISOString()
  // Sent but not finished: ask Zernio after this page is sent; the refresh below shows the answer.
  const sent = post && { status: post.status, zernio_post_id: post.zernioPostId, scheduled_for: post.scheduledFor, last_synced_at: post.lastSyncedAt }
  const inFlight = Boolean(sent && needsCheck(sent, Date.parse(nowIso), 0))
  if (sent && needsCheck(sent, Date.parse(nowIso), RECHECK_OPEN_MS) && hasZernioApiKey() && hasSupabaseSecretKey()) {
    after(() =>
      checkInFlight(createSupabaseAdminClient() as unknown as Db, { postId, every: RECHECK_OPEN_MS }).catch((error) =>
        console.error("[content] checking the open post failed", error),
      ),
    )
  }
  const canSkip = can(member.role, "content.approve_skip")

  const contentHref = clientHref(client.slug, "content")
  const rawDate = Array.isArray(search.date) ? search.date[0] : search.date
  const initialDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null
  const editable = !post || EDITABLE_STATUSES.has(post.status)
  const title = isNew ? "New post" : editable ? (post!.status === "scheduled" ? "Scheduled post" : "Edit post") : postTitle(post!)
  const description = editable
    ? `Write once, then send it to any of ${client.name}'s connected accounts. Times are in ${zoneLabel(base.settings.timezone)}.`
    : "What went out, and where. Published posts can be edited or taken down per account."

  return (
    <ConfirmProvider>
      <Link href={`${contentHref}?tab=posts`} className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Content · Posts
      </Link>
      <PageHeader
        eyebrow={client.name}
        title={title}
        description={description}
        actions={post ? <StatusTag tone={STATUS_META[post.status].tone}>{STATUS_META[post.status].label}</StatusTag> : null}
      />
      <PostWorkspace
        clientId={client.id}
        contentHref={contentHref}
        connectionsHref={clientHref(client.slug, "connections")}
        post={post}
        initialDate={initialDate}
        accounts={base.accounts}
        media={media}
        settings={base.settings}
        canWrite={canWrite}
        events={events}
        snippets={snippets}
        aiReady={hasAnthropicKey()}
        canSkip={canSkip}
        removedLinks={removedLinks}
      />
      {post && (
        <ItemPanels
          kind="post"
          clientId={client.id}
          id={post.id}
          tz={base.settings.timezone}
          isDraft={post.status === "draft" || post.status === "cancelled"}
          canWrite={canWrite}
          canSkip={canSkip}
          labels={labels}
          team={team}
          labelId={post.labelId}
          assigneeId={post.assigneeId}
          approvalMode={base.settings.approvalPosts}
          approval={post.approval}
          approvalBy={post.approvalBy}
          approvalNote={post.approvalNote}
          approvalDecidedAt={post.approvalDecidedAt}
          when={post.scheduledFor}
          comments={comments}
          versions={versions}
          results={post.targets
            .filter((t) => t.status === "published")
            .map((t) => ({ id: t.id, name: t.accountName ?? t.platform, platform: t.platform, metrics: metrics.get(t.id) ?? null }))}
          inSeries={Boolean(post.seriesId)}
          nowIso={nowIso}
        />
      )}
      {(inFlight || post?.status === "publishing") && <OverviewRefresher every={8_000} />}
    </ConfirmProvider>
  )
}

function PostSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-16 w-[420px] max-w-full" />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <Skeleton className="h-[140px] rounded-lg" />
          <Skeleton className="h-[320px] rounded-lg" />
        </div>
        <Skeleton className="h-[360px] rounded-lg" />
      </div>
    </div>
  )
}
