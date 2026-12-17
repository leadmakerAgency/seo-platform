import { ArrowLeft } from "@/components/icons"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { AccessGuard } from "@/components/layout/access-guard"
import { Skeleton } from "@/components/ui/skeleton"
import { getClientBySlug } from "@/features/clients/queries"
import { ArticleEditor } from "@/features/content/components/article-editor"
import { ItemPanels } from "@/features/content/components/item-panels"
import { getComments, getContentTeam, getLabels, getVersions } from "@/features/content/upgrade-queries"
import { getPostsLinkingTo } from "@/features/content/site-sync/queries"
import { hasAnthropicKey, isWpConnectorEnabled } from "@/lib/env.server"
import { ConfirmProvider } from "@/features/content/components/confirm"
import { getArticle, getContentBase, getEvents, getKeywordChoices, getKeywordLanguage, getMedia } from "@/features/content/queries"
import { getPlacement } from "@/features/keyword-placement/queries"
import { getCurrentMember } from "@/lib/auth"
import { clientHref, findClientSection } from "@/lib/navigation"
import { can } from "@/lib/roles"

export const metadata: Metadata = { title: "Article" }

type Props = PageProps<"/clients/[clientSlug]/content/articles/[articleId]">

export default function ArticlePage({ params }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={null}>
        <AccessGuard item={findClientSection("content")!} />
      </Suspense>
      <Suspense fallback={<EditorSkeleton />}>
        <Body params={params} />
      </Suspense>
    </div>
  )
}

async function Body({ params }: Pick<Props, "params">) {
  const [{ clientSlug, articleId }, member] = await Promise.all([params, getCurrentMember()])
  const client = await getClientBySlug(clientSlug)
  if (!client) notFound()
  const isNew = articleId === "new"
  const canWrite = can(member.role, "content.write")
  if (isNew && !canWrite) notFound()

  const [article, base, media, keywords, events, labels, team, comments, versions, keywordLang, placement] = await Promise.all([
    isNew ? Promise.resolve(null) : getArticle(client.id, articleId),
    getContentBase(client.id),
    getMedia(client.id),
    getKeywordChoices(client.id),
    isNew ? Promise.resolve([]) : getEvents("article", articleId),
    getLabels(client.id),
    getContentTeam(),
    isNew ? Promise.resolve([]) : getComments("article", articleId),
    isNew ? Promise.resolve([]) : getVersions("article", articleId),
    getKeywordLanguage(client.id),
    getPlacement(client.id),
  ])
  const keywordTargets = Object.fromEntries(
    placement.keywords.flatMap(({ id, target: t }) =>
      t
        ? [[id, {
            label: t.title,
            href: t.kind === "article" ? `${clientHref(client.slug, "content")}/articles/${t.article_id}` : t.url,
            articleId: t.article_id,
          }]]
        : [],
    ),
  )
  const nowIso = new Date().toISOString()
  if (!isNew && !article) notFound()
  const linkedPosts = article?.removedAt && article.removedUrl ? await getPostsLinkingTo(client.id, article.removedUrl) : []
  const list = clientHref(client.slug, "content")

  return (
    <ConfirmProvider>
      <div className="flex flex-col gap-1">
        <Link href={`${list}?tab=articles`} className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {client.name} · Articles
        </Link>
      </div>
      <ArticleEditor
        key={article?.id ?? "new"}
        clientId={client.id}
        listHref={list}
        connectionsHref={clientHref(client.slug, "connections")}
        settingsHref={`${list}?tab=settings`}
        article={article}
        media={media}
        keywords={keywords}
        keywordLang={keywordLang}
        rankingsHref={clientHref(client.slug, "rankings")}
        keywordTargets={keywordTargets}
        linkedPosts={linkedPosts}
        redirectsHref={
          article?.siteKind === "wp_connector" && (isWpConnectorEnabled() || can(member.role, "integrations.manage"))
            ? `${clientHref(client.slug, "on-page-seo")}?tab=redirects`
            : null
        }
        canSetTargets={can(member.role, "rankings.manage")}
        settings={base.settings}
        hasWordPress={base.wordpress.length > 0}
        gitSites={base.gitSites}
        connectorSites={base.connectorSites}
        canWrite={canWrite}
        events={events}
        aiReady={hasAnthropicKey()}
      />
      {article && (
        <ItemPanels
          kind="article"
          clientId={client.id}
          id={article.id}
          tz={base.settings.timezone}
          isDraft={article.status === "draft"}
          canWrite={canWrite}
          canSkip={can(member.role, "content.approve_skip")}
          labels={labels}
          team={team}
          labelId={article.labelId}
          assigneeId={article.assigneeId}
          approvalMode={base.settings.approvalArticles}
          approval={article.approval}
          approvalBy={article.approvalBy}
          approvalNote={article.approvalNote}
          approvalDecidedAt={article.approvalDecidedAt}
          when={article.publishAt}
          comments={comments}
          versions={versions}
          nowIso={nowIso}
        />
      )}
    </ConfirmProvider>
  )
}

function EditorSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-[520px] w-full rounded-lg" />
      </div>
      <Skeleton className="h-[520px] w-full rounded-lg" />
    </div>
  )
}
