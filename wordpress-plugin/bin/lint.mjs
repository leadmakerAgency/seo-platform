#!/usr/bin/env node
// Static safety checks that need no PHP: run everywhere, before PHPCS.
// PHPCS (WPCS + PHPCompatibilityWP) runs too when `composer` and `php` exist.
//
//   node wordpress-plugin/bin/lint.mjs

import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const SRC = join(ROOT, "leadmaker-connector")

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const abs = join(dir, name)
    return statSync(abs).isDirectory() ? walk(abs) : [abs]
  })
}

// Patterns malware scanners flag, or that WordPress review rejects.
const FORBIDDEN = [
  [/\beval\s*\(/, "eval()"],
  [/\bassert\s*\(\s*['"$]/, "assert() with a string"],
  [/\bcreate_function\s*\(/, "create_function()"],
  [/\bextract\s*\(/, "extract()"],
  [/\bbase64_decode\s*\(/, "base64_decode()"],
  [/\b(gzinflate|gzuncompress|str_rot13)\s*\(/, "obfuscation helper"],
  [/\b(shell_exec|exec|system|passthru|proc_open|popen|pcntl_exec)\s*\(/, "process execution"],
  [/`[^`\n]*\$[^`\n]*`/, "backtick shell execution"],
  [/\b(include|require)(_once)?\s*\(?\s*['"]https?:/i, "remote include"],
  [/\bcurl_(init|exec)\s*\(/, "raw cURL (use wp_remote_*)"],
  [/\bfile_get_contents\s*\(\s*['"]https?:/i, "remote file_get_contents"],
]

// PHP 8-only syntax that would break PHP 7.4.
const PHP8_ONLY = [
  [/\?->/, "nullsafe operator ?->"],
  [/\bmatch\s*\(/, "match expression"],
  [/#\[/, "attribute #[...]"],
  [/\bstr_(contains|starts_with|ends_with)\s*\(/, "PHP 8 string function"],
  [/\breadonly\s/, "readonly"],
  [/\benum\s+\w+/, "enum"],
  [/function\s*\w*\s*\([^)]*\b(int|string|float|bool|array)\s*\|\s*\w+/, "union type"],
  [/\bnever\b\s*{/, "never return type"],
  [/,\s*\)\s*{/, "trailing comma in a parameter list"],
]

const problems = []
const add = (file, msg) => problems.push(`${relative(ROOT, file).split(sep).join("/")}: ${msg}`)

for (const file of walk(SRC)) {
  const rel = relative(SRC, file).split(sep).join("/")
  if (/^tests\//.test(rel)) continue

  if (rel.endsWith(".php")) {
    const src = readFileSync(file, "utf8")
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1")

    const guard =
      rel === "uninstall.php"
        ? /defined\(\s*'WP_UNINSTALL_PLUGIN'\s*\)\s*\|\|\s*exit;/
        : /defined\(\s*'ABSPATH'\s*\)\s*\|\|\s*exit;/
    if (!guard.test(src) && !/Silence is golden/.test(src))
      add(file, "missing the direct-access guard")

    for (const [re, label] of FORBIDDEN)
      if (label && re.test(code)) add(file, `forbidden: ${label}`)
    for (const [re, label] of PHP8_ONLY)
      if (re.test(code)) add(file, `PHP 7.4 incompatible: ${label}`)

    for (const m of code.matchAll(
      /\b(?:__|_e|_x|_n|esc_html__|esc_html_e|esc_attr__|esc_attr_e|esc_html_x|esc_attr_x)\s*\(([^;]*?)\)/g,
    )) {
      const domain = m[1].match(/'([a-z0-9-]+)'\s*$/)?.[1]
      if (domain && domain !== "leadmaker-connector") add(file, `wrong text domain '${domain}'`)
    }

    // Every PHP symbol lives in the LeadMaker\Connector namespace; hooks use the long prefix
    // (WPCS rejects prefixes shorter than 4 characters, and "lmc" is easy to collide with).
    if (!/Silence is golden/.test(src) && !/^namespace\s+LeadMaker\\Connector(\\\w+)?;/m.test(src))
      add(file, "not in the LeadMaker\\Connector namespace")
    for (const m of code.matchAll(/\bdefine\(\s*'(\w+)'/g))
      add(file, `global constant ${m[1]} (use a namespaced const)`)
    // Cache plugins' own purge hooks, fired on purpose after a change (includes/class-cache.php).
    const THIRD_PARTY_HOOKS = new Set([
      "litespeed_purge_post",
      "litespeed_purge_all",
      "cloudflare_purge_by_url",
    ])
    for (const m of code.matchAll(/\b(?:do_action|apply_filters)\(\s*'([^']+)'/g)) {
      if (!/^leadmaker_connector_/.test(m[1]) && !THIRD_PARTY_HOOKS.has(m[1]))
        add(file, `hook '${m[1]}' must start with leadmaker_connector_`)
    }
  }

  if (/\.(js|css)$/.test(rel)) {
    const src = readFileSync(file, "utf8")
    if (/https?:\/\/(?!www\.w3\.org)/.test(src)) add(file, "external URL in an asset (no CDNs)")
  }
}

let phpcs = "skipped (php/composer not installed; CI runs it)"
const vendorPhpcs = join(
  ROOT,
  "vendor",
  "bin",
  process.platform === "win32" ? "phpcs.bat" : "phpcs",
)
if (existsSync(vendorPhpcs)) {
  const r = spawnSync(vendorPhpcs, ["--standard=" + join(ROOT, "phpcs.xml.dist")], {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  })
  phpcs = r.status === 0 ? "clean" : "FAILED"
  if (r.status !== 0) problems.push("PHPCS reported problems (see above)")
}

if (problems.length) {
  console.error(`✖ ${problems.length} problem(s):\n  ` + problems.join("\n  "))
  process.exit(1)
}
console.log(`✔ static checks passed · PHPCS: ${phpcs}`)
