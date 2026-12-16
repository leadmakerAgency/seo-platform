import { Extension, type Editor } from "@tiptap/react"
import type { Node as DocNode } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"

import { findKeywords, type CompiledKeyword, type Match } from "@/lib/keyword-match/match"
import { emptyPageText, type PageText } from "@/lib/keyword-match/zones"

/**
 * Yellow marks for tracked keywords in the article editor (plan section 6a). They are ProseMirror
 * decorations: paint over the text, never part of the document, so they can't be saved, copied,
 * undone or published. Blocks that didn't change keep their result (ProseMirror nodes are
 * immutable), so typing only re-checks one paragraph.
 */

export type MarkSettings = {
  keywords: CompiledKeyword[]
  /** The focus keyword's id: painted stronger. */
  focusId: string | null
  lang: string | null
  on: boolean
}

type MarksState = { settings: MarkSettings; cache: WeakMap<DocNode, Match[]>; set: DecorationSet }

const key = new PluginKey<MarksState>("keywordMarks")
const OFF: MarkSettings = { keywords: [], focusId: null, lang: null, on: false }

/** A block's text, one character per document position, so match offsets are positions. */
const blockText = (node: DocNode) => node.textBetween(0, node.content.size, undefined, " ")

const isTextBlock = (node: DocNode) => node.isTextblock && node.type.name !== "codeBlock"

function paint(doc: DocNode, settings: MarkSettings, cache: WeakMap<DocNode, Match[]>): DecorationSet {
  if (!settings.on || !settings.keywords.length) return DecorationSet.empty
  const names = new Map(settings.keywords.map((k) => [k.id, k.phrase]))
  const out: Decoration[] = []
  doc.descendants((node, pos) => {
    if (!isTextBlock(node)) return true
    let found = cache.get(node)
    if (!found) {
      found = findKeywords(blockText(node), settings.keywords, settings.lang)
      cache.set(node, found)
    }
    const at = pos + 1

    // Overlapping exact matches ("car insurance" inside "cheap car insurance") share one mark.
    const groups: { start: number; end: number; ids: Set<string> }[] = []
    for (const m of found) {
      if (m.level !== "exact") continue
      const last = groups[groups.length - 1]
      if (last && m.start < last.end) {
        last.end = Math.max(last.end, m.end)
        last.ids.add(m.id)
      } else groups.push({ start: m.start, end: m.end, ids: new Set([m.id]) })
    }
    const label = (ids: Iterable<string>) => [...ids].map((id) => names.get(id)).filter(Boolean).join(" · ")
    for (const g of groups) {
      const focus = settings.focusId !== null && g.ids.has(settings.focusId)
      out.push(
        Decoration.inline(at + g.start, at + g.end, {
          class: focus ? "kw-mark kw-mark-focus" : "kw-mark",
          title: `Keyword: ${label(g.ids)}`,
        }),
      )
    }

    const loose = new Map<string, { start: number; end: number; ids: Set<string> }>()
    for (const m of found) {
      if (m.level !== "close") continue
      for (const p of m.parts) {
        if (groups.some((g) => p.start < g.end && p.end > g.start)) continue
        const k = `${p.start}-${p.end}`
        const part = loose.get(k) ?? { ...p, ids: new Set<string>() }
        part.ids.add(m.id)
        loose.set(k, part)
      }
    }
    for (const p of loose.values()) {
      out.push(
        Decoration.inline(at + p.start, at + p.end, { class: "kw-mark-close", title: `Close match: ${label(p.ids)}` }),
      )
    }
    return false
  })
  return DecorationSet.create(doc, out)
}

export const KeywordMarks = Extension.create({
  name: "keywordMarks",
  addProseMirrorPlugins() {
    return [
      new Plugin<MarksState>({
        key,
        state: {
          init: () => ({ settings: OFF, cache: new WeakMap(), set: DecorationSet.empty }),
          apply(tr, prev, _old, state) {
            const next = tr.getMeta(key) as MarkSettings | undefined
            if (!next && !tr.docChanged) return prev
            const settings = next ?? prev.settings
            // New keywords: every block is checked again.
            const same = !next || (next.keywords === prev.settings.keywords && next.lang === prev.settings.lang)
            const cache = same ? prev.cache : new WeakMap<DocNode, Match[]>()
            return { settings, cache, set: paint(state.doc, settings, cache) }
          },
        },
        props: { decorations: (state) => key.getState(state)?.set },
      }),
    ]
  },
})

/** Changes what is painted. Not a document change: no autosave, no undo step. */
export function setKeywordMarks(editor: Editor, settings: MarkSettings) {
  editor.view.dispatch(editor.state.tr.setMeta(key, settings))
}

/** The document in zones, for the side panel's counts. The title and SEO fields are added by the caller. */
export function docZones(doc: DocNode): PageText {
  const page = emptyPageText()
  doc.descendants((node) => {
    if (node.type.name === "image") {
      const alt = String(node.attrs.alt ?? "").trim()
      if (alt) page.alts.push(alt)
    }
    if (!isTextBlock(node)) return true
    const text = blockText(node)
    if (text.trim()) (node.type.name === "heading" ? page.headings : page.text).push(text)
    return true
  })
  return page
}

/** Moves to the next place a keyword appears (after the cursor, then from the top). */
export function jumpToKeyword(editor: Editor, keyword: CompiledKeyword, lang: string | null): boolean {
  const places: { from: number; to: number }[] = []
  editor.state.doc.descendants((node, pos) => {
    if (!isTextBlock(node)) return true
    for (const m of findKeywords(blockText(node), [keyword], lang)) places.push({ from: pos + 1 + m.start, to: pos + 1 + m.end })
    return false
  })
  if (!places.length) return false
  const cursor = editor.state.selection.to
  const next = places.find((p) => p.from >= cursor) ?? places[0]
  editor.commands.setTextSelection(next)
  if (editor.isEditable) editor.commands.focus(undefined, { scrollIntoView: false })
  const { node } = editor.view.domAtPos(next.from)
  const el = node instanceof Element ? node : node.parentElement
  el?.scrollIntoView({ block: "center", behavior: "smooth" })
  return true
}
