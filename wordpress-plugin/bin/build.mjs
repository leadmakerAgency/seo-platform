#!/usr/bin/env node
// Builds dist/leadmaker-connector-{version}.zip from the runtime files only.
// The zip has a single top-level folder, so WordPress's "Upload Plugin" accepts it.
// No dependencies: a small ZIP writer on top of node:zlib.
//
//   node wordpress-plugin/bin/build.mjs

import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { crc32, deflateRawSync } from "node:zlib"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const SLUG = "leadmaker-connector"
const SRC = join(ROOT, SLUG)
const DIST = join(ROOT, "dist")

// What ships. Anything else in the plugin folder (tests, dotfiles) stays out.
const INCLUDE = [
  "leadmaker-connector.php",
  "readme.txt",
  "uninstall.php",
  "index.php",
  "includes",
  "assets",
  "languages",
]
const SKIP = /(^|[\\/])(\.|node_modules|tests?)([\\/]|$)|\.(map|md|log)$/i

export function readVersions() {
  const main = readFileSync(join(SRC, `${SLUG}.php`), "utf8")
  const readme = readFileSync(join(SRC, "readme.txt"), "utf8")
  const header = main.match(/^\s*\*\s*Version:\s*([0-9][^\s]*)/m)?.[1]
  const constant = main.match(/^const VERSION\s*=\s*'([^']+)';/m)?.[1]
  const stable = readme.match(/^Stable tag:\s*(\S+)/m)?.[1]
  return { header, constant, stable }
}

function listFiles(abs) {
  const st = statSync(abs)
  if (st.isFile()) return [abs]
  return readdirSync(abs)
    .sort()
    .flatMap((name) => listFiles(join(abs, name)))
}

function dosTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

/** Write a ZIP (deflate, no zip64; plugin zips are small). */
export function zip(entries) {
  const { time, day } = dosTime(new Date(2026, 0, 1)) // fixed, so builds are reproducible
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8")
    const isDir = name.endsWith("/")
    const packed = isDir ? Buffer.alloc(0) : deflateRawSync(data, { level: 9 })
    const crc = isDir ? 0 : crc32(data)
    const method = isDir ? 0 : 8

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc >>> 0, 14)
    local.writeUInt32LE(packed.length, 18)
    local.writeUInt32LE(isDir ? 0 : data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, nameBuf, packed)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4) // made by: Unix, 2.0
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(day, 14)
    central.writeUInt32LE(crc >>> 0, 16)
    central.writeUInt32LE(packed.length, 20)
    central.writeUInt32LE(isDir ? 0 : data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(((isDir ? 0o40755 : 0o100644) << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)

    offset += local.length + nameBuf.length + packed.length
  }
  const centralBuf = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, end])
}

/**
 * Build the zip. For tests, `version` builds the same code under another version number (the
 * files on disk are not changed), `extra` adds files, and `name` is the output file name.
 *
 * @param {{version?: string, name?: string, extra?: {name: string, data: Buffer}[]}} [opts]
 */
export function build(opts = {}) {
  const { header, constant, stable } = readVersions()
  if (!header || header !== constant || header !== stable) {
    throw new Error(
      `Version mismatch: header ${header}, VERSION ${constant}, readme Stable tag ${stable}`,
    )
  }
  const version = opts.version ?? header

  const files = INCLUDE.flatMap((p) => listFiles(join(SRC, p)))
    .map((abs) => relative(SRC, abs).split(sep).join("/"))
    .filter((rel) => !SKIP.test(rel))

  const dirs = new Set([`${SLUG}/`])
  for (const rel of files) {
    const parts = rel.split("/").slice(0, -1)
    for (let i = 1; i <= parts.length; i++) dirs.add(`${SLUG}/${parts.slice(0, i).join("/")}/`)
  }

  const read = (rel) => {
    const data = readFileSync(join(SRC, rel))
    if (version === header) return data
    if (rel === `${SLUG}.php`) {
      return Buffer.from(
        data
          .toString("utf8")
          .replace(/^(\s*\*\s*Version:\s*)\S+/m, `$1${version}`)
          .replace(/^const VERSION\s*=\s*'[^']+';/m, `const VERSION = '${version}';`),
      )
    }
    if (rel === "readme.txt") {
      return Buffer.from(data.toString("utf8").replace(/^(Stable tag:\s*)\S+/m, `$1${version}`))
    }
    return data
  }

  const entries = [
    ...[...dirs].sort().map((name) => ({ name, data: Buffer.alloc(0) })),
    ...files.map((rel) => ({ name: `${SLUG}/${rel}`, data: read(rel) })),
    ...(opts.extra ?? []).map((e) => ({ name: `${SLUG}/${e.name}`, data: e.data })),
  ]

  const out = join(DIST, opts.name ?? `${SLUG}-${version}.zip`)
  mkdirSync(dirname(out), { recursive: true })
  rmSync(out, { force: true })
  const buf = zip(entries)
  writeFileSync(out, buf)

  const sha384 = createHash("sha384").update(buf).digest("hex")
  return { out, version, files: files.length, bytes: buf.length, sha384 }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = build()
  console.log(
    `Built ${relative(process.cwd(), r.out)} (v${r.version}, ${r.files} files, ${r.bytes} bytes)`,
  )
  console.log(`sha384 ${r.sha384}`)
}
