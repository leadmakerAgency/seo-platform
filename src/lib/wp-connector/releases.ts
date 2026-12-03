import { versionAtLeast } from "./site"

/**
 * Plugin releases (docs/plans/wp-connector/10-releases-updates.md). Pure: which release a site
 * should be offered, and what the plugin is told about it. Checked in scripts/wp-connector-check.ts.
 */

export type ReleaseChannel = "stable" | "beta"

export type ReleaseRow = {
  version: string
  channel: string
  zip_path: string
  size_bytes: number
  sha384: string
  signature: string
  requires_wp: string
  requires_php: string
  tested_wp: string | null
  changelog: string
  released_at: string
  yanked_at: string | null
}

export const RELEASE_COLUMNS =
  "version, channel, zip_path, size_bytes, sha384, signature, requires_wp, requires_php, tested_wp, changelog, released_at, yanked_at"

export const isReleaseVersion = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/.test(v)

/** -1, 0 or 1, comparing "1.2.10" style versions number by number. */
export function compareVersions(a: string, b: string): number {
  if (a === b) return 0
  return versionAtLeast(a, b) ? (versionAtLeast(b, a) ? 0 : 1) : -1
}

/**
 * The newest release for a site: not yanked, in its channel ("beta" sites also get stable
 * releases), and running on its WordPress and PHP when it told us which.
 */
export function pickRelease(
  rows: readonly ReleaseRow[],
  opts: { channel?: ReleaseChannel; wp?: string | null; php?: string | null } = {},
): ReleaseRow | null {
  const channel = opts.channel ?? "stable"
  let best: ReleaseRow | null = null
  for (const row of rows) {
    if (row.yanked_at || !isReleaseVersion(row.version)) continue
    if (row.channel !== "stable" && row.channel !== channel) continue
    if (opts.wp && !versionAtLeast(opts.wp, row.requires_wp)) continue
    if (opts.php && !versionAtLeast(opts.php, row.requires_php)) continue
    if (!best || compareVersions(row.version, best.version) > 0) best = row
  }
  return best
}

/** What the plugin's updater reads (see Updater::clean() in the plugin). */
export function releaseForPlugin(row: ReleaseRow) {
  return {
    version: row.version,
    sha384: row.sha384,
    signature: row.signature,
    requires: row.requires_wp,
    requires_php: row.requires_php,
    tested: row.tested_wp ?? "",
    changelog: row.changelog,
    released_at: row.released_at,
  }
}

/** A version from a query string ("7.1.5", "8.3", "6.9-beta1"), or null. */
export function cleanVersionParam(v: string | null): string | null {
  return v && /^[0-9]+(\.[0-9]+){0,3}([.+-][0-9A-Za-z.+-]{0,20})?$/.test(v) ? v : null
}
