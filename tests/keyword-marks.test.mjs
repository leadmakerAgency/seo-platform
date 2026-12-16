import assert from "node:assert/strict"
import { test } from "node:test"

import { getSchema } from "@tiptap/core"
import { EditorState } from "@tiptap/pm/state"
import StarterKit from "@tiptap/starter-kit"

import { docZones, KeywordMarks, setKeywordMarks } from "@/features/keyword-placement/components/keyword-marks"
import { compileKeywords } from "@/lib/keyword-match/match"

const schema = getSchema([StarterKit])
const t = (text, ...marks) => schema.text(text, marks.map((m) => schema.mark(m)))
const n = (type, ...content) => schema.node(type, null, content)

const doc = n(
  "doc",
  schema.node("heading", { level: 2 }, [t("Car insurance in Phoenix")]),
  n("paragraph", t("Cheap "), t("car", "bold"), t(" insurance"), n("hardBreak"), t("Phoenix drivers like.")),
  n("bulletList", n("listItem", n("paragraph", t("We offer car insurance")))),
  n("codeBlock", t("car insurance")),
)
const keywords = compileKeywords([
  { id: "a", phrase: "car insurance" },
  { id: "b", phrase: "car insurance phoenix" },
  { id: "c", phrase: "boat insurance" },
])

/** The same calls the editor makes, without a browser. */
function editorWith(settings) {
  const [plugin] = KeywordMarks.config.addProseMirrorPlugins.call({})
  let state = EditorState.create({ schema, doc, plugins: [plugin] })
  const changed = []
  const editor = {
    get state() {
      return state
    },
    view: {
      dispatch(tr) {
        changed.push(tr.docChanged)
        state = state.apply(tr)
      },
    },
  }
  setKeywordMarks(editor, settings)
  const marks = () =>
    plugin.props
      .decorations(state)
      .find()
      .map((d) => ({ text: state.doc.textBetween(d.from, d.to, "|", " "), cls: d.type.attrs.class, title: d.type.attrs.title }))
  return { editor, marks, changed }
}

const on = { keywords, focusId: "b", lang: "en", on: true }

test("marks sit on the right words", () => {
  const { marks } = editorWith(on)
  assert.deepEqual(
    marks().map((m) => `${m.cls}: ${m.text}`),
    [
      "kw-mark: Car insurance",
      "kw-mark-close: Phoenix",
      "kw-mark kw-mark-focus: car insurance Phoenix",
      "kw-mark: car insurance",
    ],
  )
  assert.equal(marks()[2].title, "Keyword: car insurance phoenix · car insurance")
})

test("the document is never changed by the marks", () => {
  const before = JSON.stringify(doc.toJSON())
  const { editor, changed } = editorWith(on)
  setKeywordMarks(editor, { ...on, focusId: "a" })
  setKeywordMarks(editor, { ...on, on: false })
  assert.equal(JSON.stringify(editor.state.doc.toJSON()), before)
  assert.deepEqual(changed, [false, false, false])
})

test("switched off, nothing is painted", () => {
  assert.deepEqual(editorWith({ ...on, on: false }).marks(), [])
})

test("typing updates the marks", () => {
  const { editor, marks } = editorWith(on)
  editor.view.dispatch(editor.state.tr.insertText("Boat insurance and ", 1))
  assert.equal(marks()[0].text, "Boat insurance")
  assert.equal(marks().length, 5)
})

test("zones of the document, code left out", () => {
  const z = docZones(doc)
  assert.deepEqual(z.headings, ["Car insurance in Phoenix"])
  assert.deepEqual(z.text, ["Cheap car insurance Phoenix drivers like.", "We offer car insurance"])
})
