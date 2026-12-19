"use client"

import Image from "@tiptap/extension-image"
import { Placeholder } from "@tiptap/extensions"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  Bold,
  CalendarClock,
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Send,
  Trash2,
  Undo2,
  Unlink,
  X,
} from "@/components/icons"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { ChipsInput } from "@/components/common/chips-input"
import { StatusTag } from "@/components/common/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { roleLabel } from "@/features/keyword-roles/constants"
import { ROLE_GROUP, type KeywordRole } from "@/lib/keyword-role/types"
import { Textarea } from "@/components/ui/textarea"
import { compileKeywords } from "@/lib/keyword-match/match"
import { emptyPageText, matchPage, pageWords } from "@/lib/keyword-match/zones"
import { cn } from "@/lib/utils"
import {
  deleteArticleDraft,
  deleteArticleFromWordPress,
  loadMediaRows,
  markSeoPasted,
  publishArticle,
  saveArticle,
  unpublishArticle,
  updateArticleOnWordPress,
  type ArticleInput,
} from "../actions"
import { articleChecks, META_MAX, REMOVED_LABEL, SEO_TITLE_MAX, slugify, STATUS_META, wordsOf } from "../constants"
import { setKeywordTarget } from "@/features/keyword-placement/actions"
import { ArticleKeywords, Contains, type OtherTarget } from "@/features/keyword-placement/components/article-keywords"
import { docZones, jumpToKeyword, KeywordMarks, setKeywordMarks } from "@/features/keyword-placement/components/keyword-marks"
import { useHighlight } from "@/features/keyword-placement/components/use-highlight"
import { listWpCategories, type WpCategory } from "@/features/wp-connector/on-page-actions"
import type { ArticleFull, ConnectorSiteLite, ContentEvent, ContentSettings, GitSiteLite, MediaRow } from "../queries"
import { formatInZone, utcToZoned, zonedToUtc, zoneLabel } from "../time"
import { ArticleAi } from "./article-ai"
import { useConfirm } from "./confirm"
import { DeployStatus } from "./deploy-status"
import { MediaThumb, UploadButton } from "./media-library"
import { History } from "./post-editor"
import { RemovedBox, SiteCheckLine } from "./site-sync"
import { useMediaUpload } from "./use-media-upload"

type Keyword = { id: string; phrase: string; role?: KeywordRole | null; rolePage?: string | null }

const groupOf = (k: Keyword) => (k.role ? ROLE_GROUP[k.role] : null)
/** Focus keyword choices: article keywords first (docs/plans/keyword-roles). */
const FOCUS_GROUPS: { label: string; pick: (k: Keyword) => boolean }[] = [
  { label: "Article keywords", pick: (k) => groupOf(k) === "article" },
  { label: "Mixed", pick: (k) => groupOf(k) === "mixed" || groupOf(k) === null },
  { label: "Site page keywords (better on a page)", pick: (k) => groupOf(k) === "page" },
  { label: "Not about the client", pick: (k) => groupOf(k) === "off_topic" },
]

/** Under the focus keyword: a site page keyword is a warning; an article keyword names its page. */
function FocusRoleNote({ keyword }: { keyword: Keyword | null }) {
  if (!keyword?.role) return null
  const group = ROLE_GROUP[keyword.role]
  if (group === "page") {
    return (
      <p className="rounded-md border-l-2 border-warning bg-warning-soft px-2.5 py-1.5 text-xs">
        This keyword belongs on a site page ({roleLabel(keyword.role, keyword.rolePage ?? null)}). An article aimed at it
        competes with that page. Pick an article keyword, or answer a question around it and link to the page.
      </p>
    )
  }
  if (group === "article" && keyword.rolePage) {
    return <p className="text-xs text-muted-foreground">Link to the {keyword.rolePage} page from this article.</p>
  }
  return null
}

const AUTOSAVE_MS = 10_000

/** Stands for a focus keyword typed by hand that isn't tracked. */
const FREE_FOCUS = "focus"

export function ArticleEditor({
  clientId,
  listHref,
  connectionsHref,
  settingsHref,
  article,
  media,
  keywords,
  keywordLang = "en",
  rankingsHref,
  keywordTargets = {},
  canSetTargets = false,
  linkedPosts = [],
  redirectsHref = null,
  settings,
  hasWordPress,
  gitSites = [],
  connectorSites = [],
  canWrite,
  events,
  aiReady = false,
}: {
  clientId: string
  listHref: string
  connectionsHref: string
  settingsHref: string
  article: ArticleFull | null
  media: MediaRow[]
  keywords: Keyword[]
  /** The language tracked keywords are matched in. */
  keywordLang?: string
  rankingsHref: string
  /** The page each tracked keyword is meant for, by keyword id. */
  keywordTargets?: Record<string, OtherTarget>
  canSetTargets?: boolean
  /** For an article removed from the site: posts still to go out that link to it. */
  linkedPosts?: { id: string; title: string; scheduled: boolean }[]
  redirectsHref?: string | null
  settings: ContentSettings
  hasWordPress: boolean
  /** Connected Git sites (Sveltia / Decap): the other place articles can go. */
  gitSites?: GitSiteLite[]
  /** WordPress sites with the LeadMaker Connector: published straight to the site, SEO fields included. */
  connectorSites?: ConnectorSiteLite[]
  canWrite: boolean
  events: ContentEvent[]
  /** AI drafting is set up on this server. */
  aiReady?: boolean
}) {
  const router = useRouter()
  const confirm = useConfirm()
  const tz = settings.timezone
  // Destination: "wordpress" (Zernio), "git:<id>" or "wpc:<id>" (the LeadMaker Connector).
  // Fixed once the article was sent anywhere.
  const sentAnywhere = Boolean(
    article && (article.sentVersion !== null || article.wpArticleId || article.gitPath || article.wpPostId),
  )
  const savedDest = article
    ? article.siteKind === "git" && article.gitConnectionId
      ? `git:${article.gitConnectionId}`
      : article.siteKind === "wp_connector" && article.wpConnectionId
        ? `wpc:${article.wpConnectionId}`
        : "wordpress"
    : null
  // A draft saved before its site was connected (or after that site was removed) would stay
  // pointed at a place that isn't there, and the "Publish to" picker only shows with two or
  // more sites. Until it has been sent anywhere, such a draft gets the same default as a new one.
  const savedDestAvailable =
    savedDest === "wordpress"
      ? hasWordPress
      : savedDest?.startsWith("git:")
        ? gitSites.some((g) => `git:${g.id}` === savedDest)
        : savedDest?.startsWith("wpc:")
          ? connectorSites.some((w) => `wpc:${w.id}` === savedDest)
          : false
  const defaultDest =
    settings.siteKind === "git" && settings.gitConnectionId
      ? `git:${settings.gitConnectionId}`
      : settings.siteKind === "wp_connector" && settings.wpConnectorConnectionId
        ? `wpc:${settings.wpConnectorConnectionId}`
        : connectorSites[0] && !(hasWordPress && settings.wpBlogId)
          ? `wpc:${connectorSites[0].id}`
          : !hasWordPress && gitSites[0]
            ? `git:${gitSites[0].id}`
            : "wordpress"
  const initialDest = savedDest && (sentAnywhere || savedDestAvailable) ? savedDest : defaultDest
  const [dest, setDest] = useState(initialDest)
  const isGit = dest.startsWith("git:")
  const gitSite = isGit ? (gitSites.find((g) => `git:${g.id}` === dest) ?? null) : null
  const isWpc = dest.startsWith("wpc:")
  const wpcSite = isWpc ? (connectorSites.find((w) => `wpc:${w.id}` === dest) ?? null) : null
  const siteLabel = isGit ? (gitSite?.label ?? "the site") : isWpc ? (wpcSite?.label ?? "the site") : "WordPress"
  const [cats, setCats] = useState<number[]>(
    article?.wpCategories?.length ? article.wpCategories : settings.wpDefaultCategories,
  )
  const [catList, setCatList] = useState<WpCategory[] | null>(null)
  const [catError, setCatError] = useState<string | null>(null)
  useEffect(() => {
    if (!wpcSite) return
    let live = true
    void listWpCategories(wpcSite.id).then((r) => {
      if (!live) return
      if (r.ok) {
        setCatList(r.data.categories)
        setCatError(null)
      } else setCatError(r.error)
    })
    return () => {
      live = false
    }
  }, [wpcSite])
  const [authorName, setAuthorName] = useState(article?.authorName ?? "")
  const [conflict, setConflict] = useState<null | { kind: "changed" | "missing"; op: "publish" | "update" | "unpublish" }>(null)
  const [id, setId] = useState<string | null>(article?.id ?? null)
  // The saved article's ID, read at save time: a save that waited for an autosave must update
  // the article that autosave created, not insert a second one (its closure may predate the ID).
  const idRef = useRef<string | null>(article?.id ?? null)
  const [title, setTitle] = useState(article?.title ?? "")
  const [slug, setSlug] = useState(article?.slug ?? "")
  const [slugTouched, setSlugTouched] = useState(Boolean(article?.slug))
  const [html, setHtml] = useState(article?.bodyHtml ?? "")
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "")
  const [tags, setTags] = useState<string[]>(article?.tags ?? (initialDest.startsWith("git:") ? settings.gitDefaultTags : settings.wpDefaultTags))
  const [featured, setFeatured] = useState<string | null>(article?.featuredMediaId ?? null)
  const [seoTitle, setSeoTitle] = useState(article?.seoTitle ?? "")
  const [meta, setMeta] = useState(article?.metaDescription ?? "")
  const [focus, setFocus] = useState(article?.focusKeyword ?? "")
  const [keywordId, setKeywordId] = useState<string | null>(article?.keywordId ?? null)
  const [topic, setTopic] = useState(article?.topic ?? "")
  const [author, setAuthor] = useState(article?.author ?? "")
  const start0 = article?.publishAt ? utcToZoned(article.publishAt, tz) : { date: "", time: "" }
  const [date, setDate] = useState(start0.date)
  const [time, setTime] = useState(start0.time || "09:00")
  const [saved, setSaved] = useState<"saved" | "saving" | "dirty" | "error">("saved")
  // The version of the last save. Saves don't reload the page, so `article.version` (the page's
  // data) can be behind: buttons that compare versions must use the newest of the two.
  const [savedVersion, setSavedVersion] = useState<number | null>(null)
  const [pending, start] = useTransition()
  const dirty = useRef(false)
  const saving = useRef<Promise<string | null> | null>(null)

  const status = article?.status ?? "draft"
  const removed = article?.removedHow ?? null
  const onSite = isGit ? Boolean(article?.gitPath) : isWpc ? Boolean(article?.wpPostId) : Boolean(article?.wpArticleId)
  const destReady = isGit
    ? Boolean(gitSite?.ready)
    : isWpc
      ? Boolean(wpcSite && wpcSite.status === "connected" && wpcSite.canPublish)
      : hasWordPress && Boolean(settings.wpBlogId)
  const liveLink = isGit || isWpc ? (article?.liveUrl ?? null) : (article?.wpUrl ?? null)
  const readOnly = !canWrite || status === "publishing"
  // Files uploaded in this editor, shown straight away (an upload never refreshes the page).
  const [uploaded, setUploaded] = useState<MediaRow[]>([])
  const images = useMemo(
    () => [...uploaded.filter((u) => !media.some((m) => m.id === u.id)), ...media].filter((m) => m.kind === "image"),
    [media, uploaded],
  )
  const featuredRow = images.find((m) => m.id === featured) ?? null

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Image.configure({ inline: false }),
      Placeholder.configure({ placeholder: "Write the article…" }),
      KeywordMarks,
    ],
    content: article?.bodyHtml ?? "",
    editorProps: { attributes: { class: "article-body min-h-[420px] px-1 py-2", "aria-label": "Article text" } },
    onUpdate: ({ editor: e }) => {
      setHtml(e.getHTML())
      markDirty()
    },
  })

  const markDirty = () => {
    dirty.current = true
    setSaved("dirty")
  }

  const input = useCallback(
    (): ArticleInput => ({
      id: idRef.current ?? id,
      title,
      slug: slug || null,
      bodyHtml: editor?.getHTML() ?? html,
      excerpt: excerpt || null,
      tags,
      featuredMediaId: featured,
      seoTitle: seoTitle || null,
      metaDescription: meta || null,
      focusKeyword: focus || null,
      keywordId,
      topic: topic || null,
      author: author || null,
      publishAt: date && time ? zonedToUtc(date, time, tz) : null,
      siteKind: isGit ? "git" : isWpc ? "wp_connector" : "wordpress",
      gitConnectionId: gitSite?.id ?? null,
      wpConnectionId: wpcSite?.id ?? null,
      ...(isWpc ? { wpCategories: cats } : {}),
      authorName: authorName || null,
    }),
    [id, title, slug, editor, html, excerpt, tags, featured, seoTitle, meta, focus, keywordId, topic, author, date, time, tz, isGit, gitSite, isWpc, wpcSite, cats, authorName],
  )

  const save = useCallback(async (patch?: Partial<ArticleInput>): Promise<string | null> => {
    if (saving.current) await saving.current
    const run = (async () => {
      setSaved("saving")
      dirty.current = false
      const r = await saveArticle(clientId, { ...input(), ...patch })
      if (!r.ok) {
        dirty.current = true
        setSaved("error")
        toast.error(r.error)
        return null
      }
      setSaved(dirty.current ? "dirty" : "saved")
      setSavedVersion(r.data.version)
      if (!idRef.current) {
        idRef.current = r.data.id
        setId(r.data.id)
        // Keep the editor (and the cursor) where it is; only the address changes.
        window.history.replaceState(null, "", `${listHref}/articles/${r.data.id}`)
      }
      return r.data.id
    })()
    saving.current = run
    try {
      return await run
    } finally {
      saving.current = null
    }
  }, [clientId, input, listHref])

  /**
   * Reload the page's data without losing work: after the first save the address changes
   * (/articles/new → /articles/<id>), and a refresh then restarts this editor from the database,
   * so anything not saved yet would be dropped. Save first.
   */
  const refreshSaved = useCallback(async () => {
    if (id && dirty.current) await save()
    router.refresh()
  }, [id, save, router])

  /** The featured image is saved the moment it's chosen (library, upload or remove). */
  const chooseFeatured = (mid: string | null) => {
    field(setFeatured)(mid)
    if (id) void save({ featuredMediaId: mid })
  }

  // Autosave while typing, and before leaving.
  useEffect(() => {
    if (readOnly) return
    const t = window.setInterval(() => {
      if (dirty.current && !saving.current && (title.trim() || (editor?.getText().trim().length ?? 0) > 0)) void save()
    }, AUTOSAVE_MS)
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => {
      window.clearInterval(t)
      window.removeEventListener("beforeunload", warn)
    }
  }, [save, readOnly, title, editor])

  const field = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    markDirty()
  }

  const checks = articleChecks({
    title,
    bodyHtml: html,
    featured: Boolean(featured),
    focusKeyword: focus,
    seoTitle,
    metaDescription: meta,
    lang: keywordLang,
  })
  const words = wordsOf(html)

  // Tracked keywords: the yellow marks (painted by the editor, never saved) and the side panel.
  const [highlight, setHighlight] = useHighlight()
  const typedFocus = useDeferredValue(focus.trim())
  const focusId =
    keywordId ?? (typedFocus ? (keywords.find((k) => k.phrase.trim().toLowerCase() === typedFocus.toLowerCase())?.id ?? FREE_FOCUS) : null)
  const target = focusId ? (keywordTargets[focusId] ?? null) : null
  const isTarget = Boolean(target && id && target.articleId === id)
  const compiled = useMemo(
    () => compileKeywords(focusId === FREE_FOCUS ? [...keywords, { id: FREE_FOCUS, phrase: typedFocus }] : keywords, keywordLang),
    [keywords, focusId, typedFocus, keywordLang],
  )
  useEffect(() => {
    if (editor) setKeywordMarks(editor, { keywords: compiled, focusId, lang: keywordLang, on: highlight })
  }, [editor, compiled, focusId, keywordLang, highlight])
  // Counting waits for a quiet moment, so typing stays smooth in long articles.
  const quietHtml = useDeferredValue(html)
  const body = useMemo(
    () => ({ html: quietHtml, page: editor ? docZones(editor.state.doc) : emptyPageText() }),
    [editor, quietHtml],
  )
  const hits = useMemo(
    () =>
      matchPage(
        { ...body.page, h1: title ? [title] : [], seoTitle: seoTitle || null, meta: meta || null },
        compiled,
        { path: slug, lang: keywordLang },
      ),
    [body, title, seoTitle, meta, slug, compiled, keywordLang],
  )
  const publishAt = date && time ? zonedToUtc(date, time, tz) : null
  const version = Math.max(article?.version ?? 0, savedVersion ?? 0)
  const changedSinceSent =
    Boolean(article && article.sentVersion !== null && version > article.sentVersion) || saved === "dirty" || saved === "error"
  const wpEdit = article?.wpArticleId && settings.wpSiteUrl ? `${settings.wpSiteUrl.replace(/\/+$/, "")}/wp-admin/post.php?post=${encodeURIComponent(article.wpArticleId)}&action=edit` : null

  // Questions come first, outside the transition (a dialog opened inside one never shows).
  type Ask = Parameters<typeof confirm>[0]
  const act = async (fn: () => Promise<void>, ask?: Ask) => {
    if (ask && !(await confirm(ask))) return
    start(fn)
  }

  const publish = (mode: "now" | "schedule") => {
    if (mode === "schedule" && !publishAt) {
      toast.error("Pick a publish date and time.")
      return
    }
    void act(
      async () => {
        const saved = await save()
        if (!saved) return
        const r = await publishArticle(saved, mode)
        if (!r.ok) {
          const c = r.fieldErrors?.conflict
          if (c === "changed" || c === "missing") setConflict({ kind: c, op: "publish" })
          toast.error(r.error, { duration: 10_000 })
          await refreshSaved()
          return
        }
        toast.success(
          r.data.status === "scheduled"
            ? `Scheduled on ${siteLabel}`
            : isGit
              ? `Committed to ${gitSite?.repo ?? "the repo"}. It's usually live in a minute or two.`
              : `Published on ${siteLabel}`,
          { action: { label: "View", onClick: () => router.push(`${listHref}/articles/${saved}`) } },
        )
        // Back to the Articles list, where the article now shows with its status and link.
        dirty.current = false
        router.push(`${listHref}?tab=articles`)
      },
      {
        title: mode === "now" ? `Publish on ${siteLabel} now?` : `Schedule for ${formatInZone(publishAt!, tz)}?`,
        description:
          (isGit
            ? mode === "now"
              ? `It's committed to ${gitSite?.repo ?? "the repo"} with its images, and the site rebuilds. It's usually live within a couple of minutes.`
              : "It's committed at that time (within 5 minutes), then the site rebuilds. You can still edit or unschedule it here."
            : isWpc
              ? mode === "now"
                ? `It goes live on ${siteLabel} right away, with its images, categories and SEO title and description.`
                : "It's sent to the site at that time (within 5 minutes). You can still edit or unschedule it here."
            : mode === "now"
              ? "The article goes live on the client's site right away."
              : "WordPress publishes it at that time by itself. You can still edit or unschedule it here.") +
          (featured
            ? ""
            : " Heads-up: there's no featured image, so the post has no thumbnail on the blog list or when it's shared."),
        action: mode === "now" ? "Publish now" : "Schedule",
      },
    )
  }

  /** A removed article goes back on the site, replacing a switched-off copy when there is one. */
  const publishAgain = () =>
    void act(
      async () => {
        if (!article) return
        // Saving turns it into a draft, so only unsaved work is saved first.
        if (dirty.current && !(await save())) return
        const r = await publishArticle(article.id, "now", { force: true })
        if (r.ok) toast.success(isGit ? `Committed to ${gitSite?.repo ?? "the repo"}. It's usually live in a minute or two.` : `Published on ${siteLabel}`)
        else toast.error(r.error, { duration: 10_000 })
        await refreshSaved()
      },
      { title: `Publish it on ${siteLabel} again?`, description: "It goes live on the client's site right away, with the text as it is here.", action: "Publish again" },
    )

  /** After a conflict: send again, replacing what's on the site. */
  const overwrite = () => {
    const c = conflict
    if (!c || !article) return
    void act(async () => {
      if (!(await save())) return
      const r =
        c.op === "update"
          ? await updateArticleOnWordPress(article.id, { force: true })
          : c.op === "unpublish"
            ? await unpublishArticle(article.id, { force: true })
            : await publishArticle(article.id, "now", { force: true })
      if (r.ok) {
        setConflict(null)
        toast.success(c.op === "unpublish" ? "Unpublished on the site" : "Sent to the site")
      } else toast.error(r.error)
      await refreshSaved()
    })
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* Writing */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {removed ? <StatusTag tone="warning">{REMOVED_LABEL[removed]}</StatusTag> : <StatusTag tone={STATUS_META[status].tone}>{STATUS_META[status].label}</StatusTag>}
          {status === "published" && article?.siteState === "changed" && <StatusTag tone="info">Edited on the site</StatusTag>}
          <span aria-live="polite">
            {saved === "saving" ? "Saving…" : saved === "dirty" ? "Unsaved changes" : saved === "error" ? "Not saved" : id ? "Saved" : "Not saved yet"}
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {words} words · {Math.max(1, Math.round(words / 230))} min read
          </span>
          {canWrite && (
            <Button size="sm" variant="ghost" className="ml-auto" disabled={pending || saved === "saving"} onClick={() => act(async () => void (await save()))}>
              Save
            </Button>
          )}
        </div>

        {article?.lastError && (
          <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft p-2 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {article.lastError}
          </p>
        )}

        <Textarea
          aria-label="Title"
          value={title}
          rows={1}
          maxLength={300}
          disabled={readOnly}
          onChange={(e) => {
            field(setTitle)(e.target.value)
            if (!slugTouched) setSlug(slugify(e.target.value))
          }}
          placeholder="Article title"
          className="min-h-0 resize-none border-0 px-1 text-2xl font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-3xl"
        />
        {highlight && (
          <div className="-mt-3 px-1">
            <Contains keywords={compiled} hits={hits} zone="h1" />
          </div>
        )}

        <div className="rounded-lg border bg-card">
          {editor && !readOnly && <Toolbar editor={editor} clientId={clientId} highlight={highlight} onHighlight={setHighlight} />}
          <div className="px-4 py-2">
            <EditorContent editor={editor} />
          </div>
        </div>

        {events.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">History</h2>
            <History events={events} system={isGit || isWpc ? "LeadMaker" : "Zernio"} />
          </section>
        )}
      </div>

      {/* Side panel */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1">
        <Panel title="Publish">
          {(hasWordPress ? 1 : 0) + gitSites.length + connectorSites.length > 1 && (
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Publish to</Label>
              <Select value={dest} onValueChange={(v) => field(setDest)(v)} disabled={readOnly || sentAnywhere}>
                <SelectTrigger className="h-8 w-full" aria-label="Publish to">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {hasWordPress && (
                    <SelectItem value="wordpress">
                      {connectorSites.length ? "WordPress via Zernio" : "WordPress"}
                      {settings.wpBlogName ? ` · ${settings.wpBlogName}` : ""}
                    </SelectItem>
                  )}
                  {connectorSites.map((w) => (
                    <SelectItem key={w.id} value={`wpc:${w.id}`}>
                      {w.label} (LeadMaker Connector)
                    </SelectItem>
                  ))}
                  {gitSites.map((g) => (
                    <SelectItem key={g.id} value={`git:${g.id}`}>
                      {g.label} (Git)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {sentAnywhere && <p className="text-xs text-muted-foreground">Fixed after the first send.</p>}
            </div>
          )}
          {isWpc ? (
            !wpcSite ? (
              <p className="text-sm text-muted-foreground">
                This article&apos;s WordPress site was disconnected.{" "}
                <Link className="underline" href={connectionsHref}>
                  Check Connections
                </Link>
                .
              </p>
            ) : wpcSite.status !== "connected" ? (
              <p className="text-sm text-muted-foreground">
                {wpcSite.label} needs attention in{" "}
                <Link className="underline" href={connectionsHref}>
                  Connections
                </Link>{" "}
                before anything can be published.
              </p>
            ) : !wpcSite.canPublish ? (
              <p className="text-sm text-muted-foreground">
                The client switched off “Publish blog articles” in the LeadMaker Connector settings on {wpcSite.label}.
              </p>
            ) : null
          ) : isGit ? (
            !gitSite ? (
              <p className="text-sm text-muted-foreground">
                This article&apos;s Git site was disconnected.{" "}
                <Link className="underline" href={connectionsHref}>
                  Check Connections
                </Link>
                .
              </p>
            ) : !gitSite.ready ? (
              <p className="text-sm text-muted-foreground">
                {gitSite.status === "needs_attention" ? `${gitSite.repo} needs attention` : `Finish Set up site for ${gitSite.repo}`} in{" "}
                <Link className="underline" href={connectionsHref}>
                  Connections
                </Link>{" "}
                to publish.
              </p>
            ) : null
          ) : !hasWordPress ? (
            <p className="text-sm text-muted-foreground">
              No WordPress site is connected.{" "}
              <Link className="underline" href={connectionsHref}>
                Connect it
              </Link>{" "}
              to publish.
            </p>
          ) : !settings.wpBlogId ? (
            <p className="text-sm text-muted-foreground">
              Pick the WordPress blog in{" "}
              <Link className="underline" href={settingsHref}>
                Content settings
              </Link>{" "}
              first.
            </p>
          ) : null}
          {removed && article && (
            <RemovedBox
              article={article}
              siteLabel={siteLabel}
              tz={tz}
              canWrite={canWrite}
              canPublish={destReady}
              busy={pending}
              onPublishAgain={publishAgain}
              onDelete={() =>
                void act(async () => {
                  const r = await deleteArticleDraft(article.id)
                  if (!r.ok) return void toast.error(r.error)
                  dirty.current = false
                  router.push(`${listHref}?tab=articles`)
                }, { title: "Delete this article here too?", description: "It's removed for good. The text can't be brought back.", action: "Delete now", danger: true })
              }
              posts={linkedPosts}
              postHref={(pid) => `${listHref}/posts/${pid}`}
              redirectsHref={redirectsHref}
            />
          )}
          {isGit && article && <DeployStatus article={article} />}
          {status === "published" && article?.siteState === "changed" && (
            <p className="text-xs text-muted-foreground">Someone edited this post on the site after it was sent. Update asks before it replaces that version.</p>
          )}
          {status === "published" && article?.siteState === "not_showing" && (
            <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft p-2 text-xs">
              <CircleAlert className="mt-px size-4 shrink-0 text-warning" aria-hidden />
              {isGit ? "The page isn't showing on the site, and the repo doesn't say it was deleted. Often the site's last build failed: check its host." : "The page isn't showing on the site."}
            </p>
          )}
          {liveLink && (!isGit || article?.gitDeployState === "live" || status === "published") && (
            <a href={liveLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm text-brand underline-offset-2 hover:underline">
              <ExternalLink className="size-3.5" />
              View on the site
            </a>
          )}
          {conflict && (
            <div className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm">
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                {conflict.kind === "changed"
                  ? isWpc
                    ? "The post was edited in WordPress since it was last sent from here. Overwrite it with this version?"
                    : "The post was changed on the site (for example in the CMS) since it was published. Overwrite it with this version?"
                  : "The post was deleted on the site. Publish it again?"}
              </p>
              <div className="flex gap-2">
                <Button size="sm" disabled={pending} onClick={overwrite}>
                  {conflict.kind === "changed" ? "Overwrite" : "Publish again"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConflict(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {status !== "published" && !removed && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="pub-date" className="text-xs">
                    Publish date
                  </Label>
                  <Input id="pub-date" type="date" value={date} disabled={readOnly} onChange={(e) => field(setDate)(e.target.value)} className="h-8 w-[150px]" />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="pub-time" className="text-xs">
                    Time
                  </Label>
                  <Input id="pub-time" type="time" value={time} disabled={readOnly} onChange={(e) => field(setTime)(e.target.value)} className="h-8 w-[110px]" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{zoneLabel(tz)}</p>
            </div>
          )}
          {canWrite && destReady && !removed && (
            <div className="flex flex-wrap gap-2">
              {status === "published" ? (
                <>
                  <Button size="sm" disabled={pending || !changedSinceSent} onClick={() => act(async () => {
                    if (!(await save())) return
                    const r = await updateArticleOnWordPress(article!.id)
                    if (r.ok) toast.success(isGit ? `Update committed. ${siteLabel} rebuilds in a minute or two.` : `Updated on ${siteLabel}`)
                    else {
                      const c = r.fieldErrors?.conflict
                      if (c === "changed" || c === "missing") setConflict({ kind: c, op: "update" })
                      toast.error(r.error)
                    }
                    await refreshSaved()
                  })}>
                    <Send />
                    Update on {siteLabel}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(async () => {
                    const r = await unpublishArticle(article!.id)
                    if (r.ok) toast.success(isGit ? "Marked as a draft on the site. It comes off after the next build." : "Moved back to a draft in WordPress")
                    else {
                      const c = r.fieldErrors?.conflict
                      if (c === "changed" || c === "missing") setConflict({ kind: c, op: "unpublish" })
                      toast.error(r.error)
                    }
                    await refreshSaved()
                  }, {
                    title: "Unpublish this article?",
                    description: isGit
                      ? "The post file stays in the repo with draft: true, so the site hides it at its next build. You can publish it again."
                      : "It goes back to a draft in WordPress and comes off the site. You can publish it again.",
                    action: "Unpublish",
                    danger: true,
                  })}>
                    <Undo2 />
                    Unpublish
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" disabled={pending || !title.trim()} onClick={() => publish("now")}>
                    <Send />
                    Publish now
                  </Button>
                  <Button size="sm" variant="outline" disabled={pending || !title.trim() || !publishAt} onClick={() => publish("schedule")}>
                    <CalendarClock />
                    {status === "scheduled" ? "Reschedule" : "Schedule"}
                  </Button>
                  {status === "scheduled" && (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(async () => {
                      const r = await unpublishArticle(article!.id)
                      if (r.ok) toast.success(isGit || isWpc ? "Unscheduled. It's a draft again." : "Unscheduled. It's a WordPress draft now.")
                      else toast.error(r.error)
                      await refreshSaved()
                    })}>
                      Unschedule
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
          {status === "scheduled" && article?.publishAt && (
            <p className="text-xs text-muted-foreground">
              {isGit
                ? `Committed on ${formatInZone(article.publishAt, tz, { year: "numeric" })} (within 5 minutes); the site goes live about a minute later.`
                : isWpc
                  ? `Sent to ${siteLabel} on ${formatInZone(article.publishAt, tz, { year: "numeric" })} (within 5 minutes).`
                  : `WordPress publishes it on ${formatInZone(article.publishAt, tz, { year: "numeric" })}.`}
            </p>
          )}
          {article && (status === "published" || removed) && <SiteCheckLine article={article} />}
          {canWrite && (onSite || id) && removed !== "deleted" && (
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {onSite ? (
                <Button size="sm" variant="ghost" className="text-danger hover:text-danger" disabled={pending} onClick={() => act(async () => {
                  const r = await deleteArticleFromWordPress(article!.id)
                  if (r.ok) toast.success(`Deleted from ${siteLabel}`)
                  else toast.error(r.error)
                  await refreshSaved()
                }, {
                  title: `Delete it from ${siteLabel}?`,
                  description: isGit
                    ? "The post file is removed from the repo (its images stay), and the site drops it at the next build. Git keeps the history. It stays here as a draft."
                    : isWpc
                      ? "It moves to the WordPress trash, where it can be restored. It stays here as a draft."
                      : "WordPress deletes it for good (not to the trash). It stays here as a draft.",
                  action: `Delete from ${siteLabel}`,
                  danger: true,
                })}>
                  <Trash2 />
                  Delete from {siteLabel}
                </Button>
              ) : (
                <Button size="sm" variant="ghost" className="text-danger hover:text-danger" disabled={pending} onClick={() => act(async () => {
                  if (!id) return
                  const r = await deleteArticleDraft(id)
                  if (!r.ok) {
                    toast.error(r.error)
                    return
                  }
                  dirty.current = false
                  router.push(listHref + "?tab=articles")
                }, { title: "Delete this draft?", description: "It's removed for good. Nothing was published.", action: "Delete", danger: true })}>
                  <Trash2 />
                  Delete draft
                </Button>
              )}
            </div>
          )}
        </Panel>

        {status === "published" && !isGit && !isWpc && (
          <SeoPasteStep articleId={article!.id} seoTitle={seoTitle} meta={meta} done={Boolean(article!.seoPastedAt)} wpEdit={wpEdit} canWrite={canWrite} />
        )}

        {aiReady && !readOnly && (
          <Panel title="Write with AI">
            <ArticleAi
              clientId={clientId}
              title={title}
              keyword={focus || null}
              words={wordsOf(html)}
              getHtml={() => editor?.getHTML() ?? html}
              setBody={(next) => {
                // Through the editor, so it can be undone there; onUpdate marks the article changed.
                editor?.commands.setContent(next, { emitUpdate: true })
              }}
              setSeo={(v) => {
                setSeoTitle(v.seoTitle)
                setMeta(v.metaDescription)
                setExcerpt(v.excerpt)
                markDirty()
              }}
              saveArticle={() => save()}
              postsHref={`${listHref}?tab=posts&status=draft`}
            />
          </Panel>
        )}

        <Panel title="Search appearance">
          <SeoField id="seo-title" label="SEO title" value={seoTitle} max={SEO_TITLE_MAX} hardMax={70} disabled={readOnly} onChange={field(setSeoTitle)} placeholder={title} />
          {highlight && <Contains keywords={compiled} hits={hits} zone="seo_title" />}
          <SeoField id="meta" label="Meta description" value={meta} max={META_MAX} hardMax={170} disabled={readOnly} onChange={field(setMeta)} multiline />
          {highlight && <Contains keywords={compiled} hits={hits} zone="meta" />}
          <div className="rounded-md border bg-background p-3">
            <p className="truncate text-xs text-muted-foreground">
              {isGit && gitSite?.siteUrl && gitSite.urlPattern
                ? `${gitSite.siteUrl}${gitSite.urlPattern.replace("{slug}", slug || "…")}`
                : isWpc && wpcSite
                ? `${wpcSite.homeUrl.replace(/\/+$/, "")}/${slug || "…"}`
                : `${(settings.wpSiteUrl ?? "https://example.com").replace(/\/+$/, "")}/${slug || "…"}`}
            </p>
            <p className="line-clamp-1 text-[15px] text-[#1a0dab] dark:text-[#8ab4f8]">{seoTitle || title || "Article title"}</p>
            <p className="line-clamp-2 text-xs text-muted-foreground">{meta || excerpt || "The meta description shows here."}</p>
          </div>
          <p className="text-xs text-muted-foreground">
            {isGit
              ? gitSite?.excerptIsMeta
                ? "Written into the post. This site uses the excerpt as its meta description, so the meta description is sent as the excerpt."
                : gitSite && !gitSite.hasSeoTitleField
                  ? "The meta description is written into the post. This site has no SEO title field, so the title is used."
                  : "Written into the post's front matter."
              : isWpc
                ? `Sent to ${wpcSite?.seoName ?? "the site's SEO settings"} with the article: nothing to paste.`
                : "Zernio can't set SEO plugin fields; after publishing you paste these into WordPress."}
          </p>
        </Panel>

        <Panel title="Details">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="slug">Web address</Label>
            <Input
              id="slug"
              value={slug}
              disabled={readOnly}
              onChange={(e) => {
                setSlugTouched(true)
                field(setSlug)(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 200))
              }}
              onBlur={() => setSlug((s) => slugify(s))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Focus keyword</Label>
            {keywords.length > 0 && (
              <Select
                value={keywordId ?? "free"}
                onValueChange={(v) => {
                  if (v === "free") {
                    field(setKeywordId)(null)
                    return
                  }
                  field(setKeywordId)(v)
                  setFocus(keywords.find((k) => k.id === v)?.phrase ?? "")
                }}
                disabled={readOnly}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">Type my own</SelectItem>
                  {FOCUS_GROUPS.map(({ label, pick }) => {
                    const list = keywords.filter(pick)
                    if (!list.length) return null
                    return (
                      <SelectGroup key={label}>
                        <SelectLabel>{label}</SelectLabel>
                        {list.map((k) => (
                          <SelectItem key={k.id} value={k.id}>
                            {k.phrase}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )
                  })}
                </SelectContent>
              </Select>
            )}
            <FocusRoleNote keyword={keywords.find((k) => k.id === keywordId) ?? null} />
            {(!keywordId || keywords.length === 0) && (
              <Input value={focus} maxLength={120} disabled={readOnly} onChange={(e) => field(setFocus)(e.target.value)} placeholder="e.g. emergency plumber phoenix" aria-label="Focus keyword" />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="excerpt">Excerpt</Label>
            <Textarea id="excerpt" rows={3} maxLength={600} value={excerpt} disabled={readOnly} onChange={(e) => field(setExcerpt)(e.target.value)} placeholder="Shown on blog lists. Empty = the first lines." />
          </div>
          {isWpc && (
            <div className="flex flex-col gap-1.5">
              <Label>Categories</Label>
              {catError ? (
                <p className="text-xs text-muted-foreground">{catError}</p>
              ) : catList === null ? (
                <p className="text-xs text-muted-foreground">Loading the site&apos;s categories…</p>
              ) : catList.length === 0 ? (
                <p className="text-xs text-muted-foreground">The site has no categories.</p>
              ) : (
                <ul className="flex max-h-44 flex-col gap-1 overflow-y-auto rounded-md border p-2">
                  {catList.map((c) => (
                    <li key={c.id}>
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={cats.includes(c.id)}
                          disabled={readOnly}
                          onCheckedChange={(on) =>
                            field(setCats)(on ? [...cats, c.id].slice(0, 20) : cats.filter((x) => x !== c.id))
                          }
                        />
                        <span className={c.parent ? "pl-3" : undefined}>{c.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {catList && catList.length > 0 && cats.length === 0 && (
                <p className="text-xs text-muted-foreground">None ticked: WordPress uses its default category.</p>
              )}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tags">Tags</Label>
            <ChipsInput id="tags" values={tags} onChange={field(setTags)} max={20} maxLength={50} placeholder="Type a tag and press Enter" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="topic">Topic</Label>
              <Input id="topic" value={topic} maxLength={120} disabled={readOnly} onChange={(e) => field(setTopic)(e.target.value)} />
            </div>
            {isWpc ? null : isGit ? (
              gitSite?.hasAuthorField && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="author">Author</Label>
                  <Input id="author" value={authorName} maxLength={100} disabled={readOnly} placeholder={settings.gitDefaultAuthor ?? "Default"} onChange={(e) => field(setAuthorName)(e.target.value)} />
                </div>
              )
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="author">Author no.</Label>
                <Input id="author" inputMode="numeric" value={author} disabled={readOnly} placeholder={settings.wpDefaultAuthor ?? "Default"} onChange={(e) => field(setAuthor)(e.target.value.replace(/\D/g, "").slice(0, 12))} />
              </div>
            )}
          </div>
        </Panel>

        <Panel title="Featured image">
          {featuredRow ? (
            <div className="flex flex-col gap-2">
              <MediaThumb m={featuredRow} className="aspect-video" />
              {!featuredRow.altText && <p className="text-xs text-warning">No alt text. Add it in the Media tab.</p>}
              {featuredRow.bytes > 10 * 1024 * 1024 && <p className="text-xs text-danger">Over 10 MB: {isGit ? "too large to commit to the site" : "WordPress won't take it as a featured image"}.</p>}
              {!readOnly && (
                <Button size="sm" variant="ghost" className="w-fit" onClick={() => chooseFeatured(null)}>
                  <X />
                  Remove
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {isGit
                ? "Committed to the site's image folder together with the article."
                : isWpc
                  ? "Copied into the site's media library, with its alt text, when the article is published."
                  : "WordPress copies it into its media library when the article is published."}
            </p>
          )}
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <Button size="sm" variant="outline" disabled={images.length === 0}>
                    <ImagePlus />
                    From library
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[min(92vw,360px)]">
                  <ul className="grid max-h-[300px] grid-cols-3 gap-2 overflow-y-auto">
                    {images.map((m) => (
                      <li key={m.id}>
                        <button type="button" className="w-full rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => chooseFeatured(m.id)} aria-label={`Use ${m.title || m.fileName}`}>
                          <MediaThumb m={m} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
              <UploadButton
                clientId={clientId}
                accept="image/jpeg,image/png,image/webp,image/gif"
                refreshPage={false}
                onUploaded={(mid) => {
                  chooseFeatured(mid)
                  void loadMediaRows(clientId, [mid]).then((r) => {
                    if (r.ok) setUploaded((u) => [...r.data.rows, ...u.filter((x) => x.id !== mid)])
                  })
                }}
              />
            </div>
          )}
        </Panel>

        <ArticleKeywords
          keywords={compiled}
          tracked={keywords.length}
          focusId={focusId}
          hits={hits}
          words={pageWords(body.page)}
          on={highlight}
          onToggle={setHighlight}
          onJump={(kid) => {
            const k = compiled.find((c) => c.id === kid)
            if (editor && k) jumpToKeyword(editor, k, keywordLang)
          }}
          otherTarget={isTarget ? null : target}
          isTarget={isTarget}
          onMakeTarget={
            canSetTargets && id && focusId && focusId !== FREE_FOCUS && !target
              ? () =>
                  start(async () => {
                    const r = await setKeywordTarget(focusId, { articleId: id })
                    if (r.ok) toast.success("Target page saved")
                    else toast.error(r.error)
                  })
              : null
          }
          rankingsHref={rankingsHref}
        />

        <Panel title="Before you publish">
          <ul className="flex flex-col gap-1.5 text-sm">
            {checks.map((c) => (
              <li key={c.label} className={cn("flex items-start gap-2", c.ok ? "text-muted-foreground" : "text-foreground")}>
                {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-label="Done" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-label="To do" />}
                {c.label}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Tips only; nothing here stops publishing.</p>
        </Panel>
      </aside>
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function SeoField({
  id,
  label,
  value,
  max,
  hardMax,
  disabled,
  onChange,
  placeholder,
  multiline = false,
}: {
  id: string
  label: string
  value: string
  max: number
  hardMax: number
  disabled: boolean
  onChange: (v: string) => void
  placeholder?: string
  multiline?: boolean
}) {
  const n = value.length
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className={cn("text-xs tabular-nums", n > max ? "text-warning" : "text-muted-foreground")}>
          {n}/{max}
        </span>
      </div>
      {multiline ? (
        <Textarea id={id} rows={3} maxLength={hardMax} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input id={id} maxLength={hardMax} value={value} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  )
}

/** After publishing: paste the SEO title and meta description into the SEO plugin by hand. */
function SeoPasteStep({
  articleId,
  seoTitle,
  meta,
  done,
  wpEdit,
  canWrite,
}: {
  articleId: string
  seoTitle: string
  meta: string
  done: boolean
  wpEdit: string | null
  canWrite: boolean
}) {
  const [checked, setChecked] = useState(done)
  const [pending, start] = useTransition()
  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success(`${what} copied`),
      () => toast.error("Couldn't copy. Select the text and copy it instead."),
    )
  return (
    <section className={cn("flex flex-col gap-3 rounded-lg border p-4", checked ? "bg-card" : "border-warning/40 bg-warning-soft")}>
      <h2 className="text-sm font-semibold">Paste the SEO fields into WordPress</h2>
      <p className="text-sm text-muted-foreground">Open the post in WordPress and paste these into Yoast or Rank Math.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!seoTitle} onClick={() => copy(seoTitle, "SEO title")}>
          <Copy />
          SEO title
        </Button>
        <Button size="sm" variant="outline" disabled={!meta} onClick={() => copy(meta, "Meta description")}>
          <Copy />
          Meta description
        </Button>
        {wpEdit && (
          <Button asChild size="sm" variant="ghost">
            <a href={wpEdit} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Open in WordPress
            </a>
          </Button>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={checked}
          disabled={!canWrite || pending}
          onCheckedChange={(v) => {
            const next = Boolean(v)
            setChecked(next)
            start(async () => {
              const r = await markSeoPasted(articleId, next)
              if (!r.ok) {
                setChecked(!next)
                toast.error(r.error)
              }
            })
          }}
        />
        Done: pasted into WordPress
      </label>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

function Toolbar({ editor, clientId, highlight, onHighlight }: { editor: Editor; clientId: string; highlight: boolean; onHighlight: (on: boolean) => void }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  })
  const c = () => editor.chain().focus()
  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b bg-card/95 px-2 py-1 backdrop-blur">
      <Tool label="Heading" active={state.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}>
        <Heading2 />
      </Tool>
      <Tool label="Subheading" active={state.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}>
        <Heading3 />
      </Tool>
      <Sep />
      <Tool label="Bold" active={state.bold} onClick={() => c().toggleBold().run()}>
        <Bold />
      </Tool>
      <Tool label="Italic" active={state.italic} onClick={() => c().toggleItalic().run()}>
        <Italic />
      </Tool>
      <LinkTool editor={editor} active={state.link} />
      <Sep />
      <Tool label="Bulleted list" active={state.bullet} onClick={() => c().toggleBulletList().run()}>
        <List />
      </Tool>
      <Tool label="Numbered list" active={state.ordered} onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered />
      </Tool>
      <Tool label="Quote" active={state.quote} onClick={() => c().toggleBlockquote().run()}>
        <Quote />
      </Tool>
      <Tool label="Divider" onClick={() => c().setHorizontalRule().run()}>
        <Minus />
      </Tool>
      <ImageTool editor={editor} clientId={clientId} />
      <Sep />
      <Tool label="Undo" disabled={!state.canUndo} onClick={() => c().undo().run()}>
        <Undo2 />
      </Tool>
      <Tool label="Redo" disabled={!state.canRedo} onClick={() => c().redo().run()}>
        <Redo2 />
      </Tool>
      <Sep />
      <Tool label="Highlight tracked keywords" active={highlight} onClick={() => onHighlight(!highlight)}>
        <Highlighter />
      </Tool>
    </div>
  )
}

function Tool({ label, active = false, disabled = false, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" className={cn("size-8", active && "bg-muted text-foreground")} aria-label={label} aria-pressed={active} title={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}

const Sep = () => <span aria-hidden className="mx-1 h-5 w-px bg-border" />

function LinkTool({ editor, active }: { editor: Editor; active: boolean }) {
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState("")
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setUrl((editor.getAttributes("link").href as string | undefined) ?? "")
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className={cn("size-8", active && "bg-muted")} aria-label="Link" title="Link">
          <Link2 />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px]" align="start">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const href = url.trim()
            if (!/^(https?:\/\/|mailto:|tel:)/i.test(href)) {
              toast.error("Links start with https://, mailto: or tel:")
              return
            }
            editor.chain().focus().extendMarkRange("link").setLink({ href }).run()
            setOpen(false)
          }}
        >
          <Label htmlFor="link-url">Link to</Label>
          <Input id="link-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" autoFocus />
          <div className="flex gap-2">
            <Button size="sm" type="submit">
              Set link
            </Button>
            {active && (
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => {
                  editor.chain().focus().extendMarkRange("link").unsetLink().run()
                  setOpen(false)
                }}
              >
                <Unlink />
                Remove
              </Button>
            )}
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}

function ImageTool({ editor, clientId }: { editor: Editor; clientId: string }) {
  const { uploadInline, busy } = useMediaUpload(clientId)
  const [open, setOpen] = useState(false)
  const [alt, setAlt] = useState("")
  const file = useRef<HTMLInputElement>(null)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Image" title="Image" disabled={busy}>
          <ImagePlus />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px]" align="start">
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            const f = file.current?.files?.[0]
            if (!f) {
              toast.error("Pick an image.")
              return
            }
            const r = await uploadInline(f)
            if (!r.ok) {
              toast.error(r.error)
              return
            }
            editor.chain().focus().setImage({ src: r.url, alt: alt.trim() || undefined }).run()
            setAlt("")
            if (file.current) file.current.value = ""
            setOpen(false)
          }}
        >
          <Label htmlFor="img-file">Image</Label>
          <input id="img-file" ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="text-sm" />
          <Label htmlFor="img-alt">Alt text</Label>
          <Input id="img-alt" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="What the image shows" />
          <Button size="sm" type="submit" disabled={busy}>
            {busy ? "Uploading…" : "Insert"}
          </Button>
          <p className="text-xs text-muted-foreground">The site shows it from LeadMaker&apos;s file storage.</p>
        </form>
      </PopoverContent>
    </Popover>
  )
}
