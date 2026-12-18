import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"

/**
 * A server file must take only components from a "use client" file. Anything else (a list, a
 * function, a constant) arrives on the server as a placeholder, and the page crashes when it is
 * used ("This page couldn't load"). The build doesn't catch it, so this test does.
 */

const files = []
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f)
    if (statSync(p).isDirectory()) walk(p)
    else if (/\.(tsx?|mts)$/.test(f)) files.push(resolve(p))
  }
}
walk("src")
const client = new Set(files.filter((p) => /^\s*["']use client["']/.test(readFileSync(p, "utf8"))))
const target = (from, spec) => {
  const base = spec.startsWith("@/") ? resolve("src", spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null
  if (!base) return null
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    if (existsSync(base + ext) && statSync(base + ext).isFile()) return resolve(base + ext)
  }
  return null
}

test("server files take only components from client files", () => {
  const wrong = []
  for (const f of files) {
    if (client.has(f)) continue
    const s = readFileSync(f, "utf8")
    for (const m of s.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g)) {
      if (m[1] || !client.has(target(f, m[3]))) continue
      const values = m[2]
        .split(",")
        .map((x) => x.trim())
        .filter((x) => x && !x.startsWith("type "))
        .map((x) => x.split(/\s+as\s+/)[0])
        // Components (PascalCase) and hooks are fine; everything else is a placeholder on the server.
        .filter((n) => !/^[A-Z][a-z]/.test(n) && !/^use[A-Z]/.test(n))
      if (values.length) wrong.push(`${f.slice(resolve("src").length + 1)} takes ${values.join(", ")} from ${m[3]}`)
    }
  }
  assert.deepEqual(wrong, [])
})
