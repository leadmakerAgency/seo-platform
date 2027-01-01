import { strFromU8, strToU8, unzipSync, zipSync } from "fflate"
import { Parser } from "htmlparser2"

import type { RawCell, RawSheet } from "./paste"

/**
 * Small Excel reader and writer for the Link report (plan 13, Phase 6): only text, links and tabs.
 * The usual libraries were tried first; they don't read or write clickable links and bring 40
 * packages. Runs in the browser, loaded when someone opens a file or exports.
 */

export const MAX_FILE_BYTES = 2 * 1024 * 1024
/** A small file can unpack into a huge one; a real weekly file stays far below this. */
const MAX_UNPACKED = 40 * 1024 * 1024
const MAX_CELLS = 200_000

/** A problem with the file, in words for the person who picked it. */
export class FileProblem extends Error {
  name = "FileProblem"
}

type Attributes = Record<string, string>

/** Walks an XML part. Names lose their prefix, because some programs write "x:row" for "row". */
function walk(xml: string, on: { open?: (name: string, a: Attributes) => void; text?: (t: string) => void; close?: (name: string) => void }) {
  const local = (n: string) => n.slice(n.indexOf(":") + 1)
  const parser = new Parser(
    {
      onopentag: (name, a) => on.open?.(local(name), a),
      ontext: (t) => on.text?.(t),
      onclosetag: (name) => on.close?.(local(name)),
    },
    { xmlMode: true, decodeEntities: true },
  )
  parser.end(xml)
}

/** "C12" → [2, 11] */
function position(ref: string): [number, number] | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref)
  if (!m) return null
  let col = 0
  for (const c of m[1]) col = col * 26 + c.charCodeAt(0) - 64
  return [col - 1, Number(m[2]) - 1]
}

function relations(xml: string | null): Map<string, string> {
  const out = new Map<string, string>()
  if (xml) walk(xml, { open: (n, a) => n === "Relationship" && out.set(a.Id, a.Target) })
  return out
}

function sharedStrings(xml: string | null): string[] {
  const out: string[] = []
  if (!xml) return out
  let text = ""
  let inText = false
  let phonetic = false
  walk(xml, {
    open: (n) => {
      if (n === "si") text = ""
      else if (n === "rPh") phonetic = true
      else if (n === "t") inText = !phonetic
    },
    text: (t) => {
      if (inText) text += t
    },
    close: (n) => {
      if (n === "si") out.push(text)
      else if (n === "rPh") phonetic = false
      else if (n === "t") inText = false
    },
  })
  return out
}

function readSheet(xml: string, strings: string[], rels: Map<string, string>): RawCell[][] {
  const rows: RawCell[][] = []
  const links: [string, string][] = []
  let at: [number, number] = [0, -1]
  let type = ""
  let value = ""
  let formula = ""
  let into: "v" | "f" | null = null
  let cells = 0
  const put = (col: number, row: number, cell: RawCell) => {
    // Far-away cells are formatting, not rows of a report.
    if (col > 60 || row > 20_000) return
    if (++cells > MAX_CELLS) throw new FileProblem("This file has too many cells. Split it into smaller files.")
    for (let i = rows.length; i <= row; i++) rows.push([])
    const r = rows[row]
    for (let i = r.length; i <= col; i++) r.push({ text: "" })
    r[col] = cell
  }
  walk(xml, {
    open: (n, a) => {
      if (n === "row") at = [-1, a.r ? Number(a.r) - 1 : at[1] + 1]
      else if (n === "c") {
        at = (a.r && position(a.r)) || [at[0] + 1, at[1]]
        type = a.t ?? ""
        value = ""
        formula = ""
      } else if (n === "v" || n === "t") into = "v"
      else if (n === "f") into = "f"
      else if (n === "hyperlink" && a.ref) {
        const target = rels.get(a["r:id"] ?? Object.entries(a).find(([k]) => k.endsWith(":id"))?.[1] ?? "")
        if (target) links.push([a.ref.split(":")[0], target])
      }
    },
    text: (t) => {
      if (into === "v") value += t
      else if (into === "f") formula += t
    },
    close: (n) => {
      if (n === "v" || n === "t" || n === "f") into = null
      else if (n === "c") {
        const text = type === "s" ? (strings[Number(value)] ?? "") : type === "e" ? "" : value
        const link = /^\s*HYPERLINK\(\s*"([^"]+)"/i.exec(formula)?.[1]
        if (text || link) put(at[0], at[1], link ? { text, link } : { text })
      }
    },
  })
  for (const [ref, target] of links) {
    const p = position(ref)
    if (p) put(p[0], p[1], { text: rows[p[1]]?.[p[0]]?.text ?? "", link: target })
  }
  return rows
}

/** Every visible tab of an .xlsx file, with the address behind a cell when it's a link. */
export function readXlsx(bytes: Uint8Array): RawSheet[] {
  if (bytes.length > MAX_FILE_BYTES) throw new FileProblem("The file is larger than 2 MB. Split it into smaller files.")
  // PK: a zip. Old .xls files and files with a password start differently.
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    throw new FileProblem("This isn't an Excel .xlsx file, or it has a password. Save it again as .xlsx or .csv.")
  let files: Record<string, Uint8Array>
  let unpacked = 0
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^\/?xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/.*\.(xml|rels))$/i.test(f.name)) return false
        unpacked += f.originalSize
        if (unpacked > MAX_UNPACKED) throw new FileProblem("This file is too big to open here. Split it into smaller files.")
        return true
      },
    })
  } catch (e) {
    if (e instanceof FileProblem) throw e
    throw new FileProblem("The file couldn't be opened. It may be damaged; save it again and retry.")
  }
  const byName = new Map(Object.entries(files).map(([n, f]) => [n.replace(/^\//, "").toLowerCase(), f]))
  const part = (name: string) => {
    const f = byName.get(name.toLowerCase())
    return f ? strFromU8(f) : null
  }
  const workbook = part("xl/workbook.xml")
  if (!workbook) throw new FileProblem("This isn't an Excel .xlsx file. Save it again as .xlsx or .csv.")

  const strings = sharedStrings(part("xl/sharedStrings.xml"))
  const rels = relations(part("xl/_rels/workbook.xml.rels"))
  const tabs: { name: string; path: string }[] = []
  walk(workbook, {
    open: (n, a) => {
      if (n !== "sheet" || (a.state && a.state !== "visible")) return
      const target = rels.get(a["r:id"] ?? Object.entries(a).find(([k]) => k.endsWith(":id"))?.[1] ?? "")
      if (target) tabs.push({ name: a.name ?? "", path: target.startsWith("/") ? target.slice(1) : `xl/${target}` })
    },
  })
  return tabs.flatMap((tab) => {
    const xml = part(tab.path)
    if (!xml) return []
    const own = relations(part(tab.path.replace(/([^/]+)$/, "_rels/$1.rels")))
    return [{ name: tab.name, rows: readSheet(xml, strings, own) }]
  })
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

export type XlsxColumn = { header: string; width: number; link?: boolean }
export type XlsxSheet = { name: string; title: string; columns: XlsxColumn[]; rows: (string | number)[][] }

const xmlText = (s: string) =>
  s
    // Signs XML can't hold at all, which would make Excel call the file damaged.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

const columnName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`)

/** Excel allows 31 signs in a tab's name and none of [ ] : * ? / \ */
const tabName = (s: string) => s.replace(/[[\]:*?/\\]/g, " ").replace(/^'|'$/g, "").slice(0, 31) || "Links"

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
const DOC_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships"

/** 0 plain · 1 title bar · 2 column names · 3 cell · 4 link · 5 number */
const STYLES = `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F1F47"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9E8F2"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFC9C8D6"/></left><right style="thin"><color rgb="FFC9C8D6"/></right><top style="thin"><color rgb="FFC9C8D6"/></top><bottom style="thin"><color rgb="FFC9C8D6"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

/**
 * An Excel file: one tab each, with a title bar, column names and numbered rows. Text is stored as
 * text, never as a formula, so nothing in it can run.
 */
export function writeXlsx(sheets: XlsxSheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const add = (name: string, xml: string) => (files[name] = strToU8(HEAD + xml))
  const string = (ref: string, style: number, s: string) =>
    `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(s.slice(0, 32_000))}</t></is></c>`

  sheets.forEach((sheet, n) => {
    const last = columnName(sheet.columns.length - 1)
    const links: { ref: string; url: string }[] = []
    const body = sheet.rows.map((row, r) => {
      const cells = row.map((v, c) => {
        const ref = `${columnName(c)}${r + 3}`
        if (typeof v === "number") return `<c r="${ref}" s="5"><v>${v}</v></c>`
        // Excel refuses a file with a longer address behind a cell; the text stays.
        const linked = sheet.columns[c].link && /^https?:\/\/\S+$/i.test(v) && v.length <= 2000
        if (linked) links.push({ ref, url: v })
        return string(ref, linked ? 4 : 3, v)
      })
      return `<row r="${r + 3}">${cells.join("")}</row>`
    })
    add(
      `xl/worksheets/sheet${n + 1}.xml`,
      `<worksheet xmlns="${MAIN}" xmlns:r="${DOC_REL}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sheet.columns
        .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`)
        .join("")}</cols><sheetData><row r="1" ht="24" customHeight="1">${string("A1", 1, sheet.title)}</row><row r="2">${sheet.columns
        .map((c, i) => string(`${columnName(i)}2`, 2, c.header))
        .join("")}</row>${body.join("")}</sheetData><mergeCells count="1"><mergeCell ref="A1:${last}1"/></mergeCells>${
        links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.ref}" r:id="rId${i + 1}"/>`).join("")}</hyperlinks>` : ""
      }</worksheet>`,
    )
    if (links.length)
      add(
        `xl/worksheets/_rels/sheet${n + 1}.xml.rels`,
        `<Relationships xmlns="${PKG_REL}">${links
          .map((l, i) => `<Relationship Id="rId${i + 1}" Type="${DOC_REL}/hyperlink" Target="${xmlText(l.url)}" TargetMode="External"/>`)
          .join("")}</Relationships>`,
      )
  })

  files["xl/styles.xml"] = strToU8(STYLES)
  add(
    "xl/workbook.xml",
    `<workbook xmlns="${MAIN}" xmlns:r="${DOC_REL}"><sheets>${sheets
      .map((s, i) => `<sheet name="${xmlText(tabName(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
  )
  add(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="${PKG_REL}">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${DOC_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join("")}<Relationship Id="rId${sheets.length + 1}" Type="${DOC_REL}/styles" Target="styles.xml"/></Relationships>`,
  )
  add(
    "_rels/.rels",
    `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${DOC_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  )
  const type = "application/vnd.openxmlformats-officedocument.spreadsheetml"
  add(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`)
      .join("")}</Types>`,
  )
  return zipSync(files)
}
