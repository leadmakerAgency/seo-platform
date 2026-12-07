// Shared launcher for the WordPress Playground CLI (pinned), used by test.mjs,
// pcp.mjs and pot.mjs. Runs `wp-playground php …` and collects the output.

import { spawn } from "node:child_process"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

export const PLAYGROUND = "@wp-playground/cli@3.1.67"
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")

/**
 * Output of a run that failed for Playground's own reasons, worth one more try: parallel runs on
 * an empty cache (a fresh CI runner) can race while downloading WordPress, leaving a half-written
 * zip, wp-config.php or core file (a core function missing in wp-settings.php), and the network
 * can drop. A fatal error in our plugin never matches.
 */
export const RETRYABLE =
  /\.zip\.partial|ENOENT|ECONNRESET|ETIMEDOUT|is not a valid PHP file|Call to undefined function wp_\w+\(\) in \/wordpress\/wp-settings\.php/

const quote = (s) =>
  process.platform === "win32" ? `"${s}"` : `'${String(s).replace(/'/g, "'\\''")}'`

/**
 * @param {{php?: string, wp?: string, blueprint?: string, mounts?: [string, string][], defines?: [string, string][], script: string}} o
 * @returns {Promise<{code: number|null, out: string, seconds: number}>}
 */
export function runPhp({
  php = "8.3",
  wp = "latest",
  blueprint,
  mounts = [],
  defines = [],
  script,
}) {
  const args = ["-y", PLAYGROUND, "php", `--php=${php}`, `--wp=${wp}`, "--verbosity=quiet"]
  if (blueprint) args.push(`--blueprint=${blueprint}`)
  for (const [host, vfs] of mounts) args.push("--mount-dir", host, vfs)
  for (const [name, value] of defines) args.push("--define", name, value)
  args.push("--", script)

  return new Promise((resolve) => {
    const started = Date.now()
    // npx is a .cmd on Windows, which needs a shell; every argument is quoted.
    const child = spawn(["npx", ...args.map(quote)].join(" "), {
      shell: true,
      env: { ...process.env, MSYS_NO_PATHCONV: "1" },
    })
    let out = ""
    child.stdout.on("data", (d) => (out += d))
    child.stderr.on("data", (d) => (out += d))
    child.on("close", (code) =>
      resolve({ code, out, seconds: Math.round((Date.now() - started) / 1000) }),
    )
  })
}

/** Run a WP-CLI command inside Playground; returns the text between the markers. */
export async function runWpCli({
  php,
  wp,
  blueprint = join(ROOT, "blueprints", "wp-cli.json"),
  mounts = [],
  command,
}) {
  const r = await runPhp({
    php,
    wp,
    blueprint,
    mounts: [[join(ROOT, "tests"), "/lmc-tests"], ...mounts],
    defines: [["LMC_WP_ARGS", command.join("|")]],
    script: "/lmc-tests/wp-cli.php",
  })
  const start = r.out.indexOf("LMC_WP_BEGIN")
  const end = r.out.indexOf("LMC_WP_END")
  return {
    ...r,
    ran: start >= 0 && end >= 0,
    body: start >= 0 && end >= 0 ? r.out.slice(start + 12, end).trim() : "",
  }
}
