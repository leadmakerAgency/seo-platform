"use client"

import { Sparkles } from "@/components/icons"
import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { aiArticleDraft, aiArticleOutline, aiPostsFromArticle, aiSeoFields } from "../ai-actions"
import { useConfirm } from "./confirm"

/**
 * "Write with AI" in the article editor. Every button fills the editor with a draft; a person
 * reads and edits it. Nothing is saved to the website or published from here.
 */
export function ArticleAi({
  clientId,
  title,
  keyword,
  words,
  getHtml,
  setBody,
  setSeo,
  saveArticle,
  postsHref,
}: {
  clientId: string
  title: string
  keyword: string | null
  words: number
  getHtml: () => string
  /** Replaces the article text. */
  setBody: (html: string) => void
  setSeo: (v: { seoTitle: string; metaDescription: string; excerpt: string }) => void
  /** Saves the article and returns its ID (null when saving failed). */
  saveArticle: () => Promise<string | null>
  /** Content → Posts, drafts: where the posts made from this article appear. */
  postsHref: string
}) {
  const confirm = useConfirm()
  const [busy, setBusy] = useState<null | "outline" | "draft" | "seo" | "posts">(null)
  const off = Boolean(busy)

  const outline = async () => {
    if (words > 30) {
      const yes = await confirm({ title: "Replace the text with an outline?", description: "The article text in the editor is replaced by headings to write under. You can undo it in the editor.", action: "Make the outline" })
      if (!yes) return
    }
    setBusy("outline")
    const r = await aiArticleOutline(clientId, { title, keyword, notes: null })
    setBusy(null)
    if (!r.ok) return void toast.error(r.error)
    setBody(r.data.html)
    toast.success("Outline ready. Change the headings until the plan is right.")
  }

  const draft = async () => {
    const yes = await confirm({
      title: "Write a first draft from this outline?",
      description: "Claude writes under the headings that are in the editor and replaces the text. It is a draft: check every fact before it goes out.",
      action: "Write the draft",
    })
    if (!yes) return
    setBusy("draft")
    const r = await aiArticleDraft(clientId, { title, keyword, outlineHtml: getHtml() })
    setBusy(null)
    if (!r.ok) return void toast.error(r.error)
    setBody(r.data.html)
    toast.success("First draft written. Read it and make it the client's.")
  }

  const seo = async () => {
    setBusy("seo")
    const r = await aiSeoFields(clientId, { title, html: getHtml(), keyword })
    setBusy(null)
    if (!r.ok) return void toast.error(r.error)
    setSeo(r.data)
    toast.success("SEO title, description and excerpt filled in.")
  }

  const posts = async () => {
    setBusy("posts")
    const id = await saveArticle()
    if (!id) return void setBusy(null)
    const r = await aiPostsFromArticle(clientId, id)
    setBusy(null)
    if (!r.ok) return void toast.error(r.error)
    toast.success(`${r.data.posts.length} draft ${r.data.posts.length === 1 ? "post" : "posts"} made from this article.`, {
      action: { label: "See drafts", onClick: () => window.open(postsHref, "_blank", "noopener") },
      duration: 12_000,
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" variant="outline" size="sm" disabled={off || title.trim().length < 5} onClick={outline}>
        <Sparkles />
        {busy === "outline" ? "Planning…" : "Outline from the title"}
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={off || title.trim().length < 5} onClick={draft}>
        {busy === "draft" ? "Writing (about a minute)…" : "First draft from the outline"}
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={off || words < 100} onClick={seo}>
        {busy === "seo" ? "Writing…" : "SEO title, description, excerpt"}
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={off || words < 150} onClick={posts}>
        {busy === "posts" ? "Writing the posts…" : "Posts from this article"}
      </Button>
      <p className="text-xs text-muted-foreground">Drafts only. Uses the client&apos;s voice notes from Content settings. You read, edit and decide.</p>
    </div>
  )
}
