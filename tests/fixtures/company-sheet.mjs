import { strToU8, zipSync } from "fflate"

// A file like the outside company's: shared strings, a merged title bar, the first tab repeating
// every section, addresses behind link text, a HYPERLINK formula and a hidden tab.
export function companyFile() {
  const strings = []
  const s = (t) => (strings.push(t), strings.length - 1)
  const esc = (t) => t.replace(/&/g, "&amp;")
  const row = (n, ...c) => `<x:row r="${n}">${c.map((v, i) => (v === null ? "" : typeof v === "number" ? `<x:c r="${"ABC"[i]}${n}"><x:v>${v}</x:v></x:c>` : `<x:c r="${"ABC"[i]}${n}" t="s"><x:v>${s(v)}</x:v></x:c>`)).join("")}</x:row>`
  const sheet = (rows, links = "") =>
    `<?xml version="1.0"?><x:worksheet xmlns:x="m" xmlns:r="r"><x:sheetData>${rows}</x:sheetData>${links}</x:worksheet>`
  const first = sheet(
    row(1, "Blog Submission Report for Dmdskinsciences.com") + row(2, "S.No", "Website", "Live Link") + row(3, 1, "write.as", "https://write.as/dmd/one") +
      row(5, "Blog Sharing Report for Dmdskinsciences.com") + row(6, "S.No", "Website", "Live Link") + row(7, 1, "symbaloo.com", "Click here"),
    '<x:hyperlinks><x:hyperlink ref="C7" r:id="rId1"/></x:hyperlinks>',
  )
  const second = sheet(
    row(1, "Blog Sharing Report for Dmdskinsciences.com") + row(2, "S.No", "Website", "Live Link") + row(3, 1, "symbaloo.com", "https://www.symbaloo.com/mix/dmd?a=1&b=2") +
      `<x:row r="4"><x:c r="A4"><x:v>2</x:v></x:c><x:c r="B4" t="inlineStr"><x:is><x:t>band.us</x:t></x:is></x:c><x:c r="C4" t="str"><x:f>HYPERLINK("https://band.us/band/1","post")</x:f><x:v>post</x:v></x:c></x:row>`,
  )
  const hidden = sheet(row(1, 1, "x.com", "https://x.com/hidden"))
  const files = {
    "xl/workbook.xml": `<x:workbook xmlns:x="m" xmlns:r="r"><x:sheets><x:sheet name="Blog Submission" r:id="rId1"/><x:sheet name="Blog Sharing" r:id="rId2"/><x:sheet name="Notes" state="hidden" r:id="rId3"/></x:sheets></x:workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": first,
    "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships><Relationship Id="rId1" Target="https://www.symbaloo.com/mix/dmd?a=1&amp;b=2" TargetMode="External"/></Relationships>`,
    "xl/worksheets/sheet2.xml": second,
    "xl/worksheets/sheet3.xml": hidden,
    "xl/sharedStrings.xml": `<x:sst xmlns:x="m">${strings.map((t) => `<x:si><x:r><x:t>${esc(t.slice(0, 2))}</x:t></x:r><x:r><x:t>${esc(t.slice(2))}</x:t></x:r><x:rPh><x:t>zz</x:t></x:rPh></x:si>`).join("")}</x:sst>`,
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
}
