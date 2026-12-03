// Reads settings for the release tools: the process environment first, then the repo's
// .env.local (never committed). Values are never printed.

import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

export const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
export const ENV_LOCAL = join(REPO, ".env.local")

/** KEY=value lines of a dotenv file (quotes removed; no expansion). */
export function parseEnv(text) {
  const out = {}
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!m) continue
    let value = m[2].trim()
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    else value = value.replace(/\s+#.*$/, "")
    out[m[1]] = value
  }
  return out
}

/** One setting, or "" when it isn't set anywhere. */
export function setting(name) {
  if (process.env[name]) return process.env[name]
  const file = existsSync(ENV_LOCAL) ? parseEnv(readFileSync(ENV_LOCAL, "utf8")) : {}
  return file[name] ?? ""
}
