import "server-only"

import { createHash } from "node:crypto"

import { NextResponse } from "next/server"

import type { Db } from "@/lib/dataforseo/client"
import { isWpConnectorEnabled } from "@/lib/env.server"
import { createSupabaseAdminClient, hasSupabaseSecretKey } from "@/lib/supabase/admin"
import {
  isReleaseVersion,
  pickRelease,
  RELEASE_COLUMNS,
  type ReleaseChannel,
  type ReleaseRow,
} from "@/lib/wp-connector/releases"
import { withinRateLimit } from "./server"

/**
 * Plugin releases on the server (docs/plans/wp-connector/10-releases-updates.md): reading the
 * release list and sending a release's zip from the private "plugin-releases" bucket. The zip
 * is public by nature (clients download it from the onboarding page); what protects sites is
 * the signature the plugin checks, not the download.
 */

export const RELEASES_BUCKET = "plugin-releases"

/** Every release that isn't yanked. A handful of rows. */
export async function liveReleases(admin: Db): Promise<ReleaseRow[]> {
  const { data } = await admin
    .from("wp_plugin_releases")
    .select(RELEASE_COLUMNS)
    .is("yanked_at", null)
    .limit(500)
  return (data ?? []) as ReleaseRow[]
}

/** The newest release of a channel, for the app ("update available") and the routes. */
export async function latestRelease(
  admin: Db,
  channel: ReleaseChannel = "stable",
): Promise<ReleaseRow | null> {
  return pickRelease(await liveReleases(admin), { channel })
}

/**
 * Whether clients can be offered the plugin on their onboarding link: the connector is switched
 * on for everyone (WP_CONNECTOR_ENABLED=1) and there is a release to download.
 */
export async function connectorOfferReady(): Promise<boolean> {
  if (!isWpConnectorEnabled() || !hasSupabaseSecretKey()) return false
  try {
    return (await latestRelease(createSupabaseAdminClient() as unknown as Db)) !== null
  } catch {
    return false
  }
}

/**
 * The zip of one version (or the newest stable one when `version` is null), as a download.
 * Checks the stored file against the release's SHA-384 first: a changed file is never sent.
 */
export async function serveReleaseZip(
  headers: Headers,
  version: string | null,
): Promise<NextResponse> {
  const plain = (status: number, text: string) =>
    new NextResponse(text, {
      status,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    })
  if (!hasSupabaseSecretKey()) return plain(503, "Not available right now.")
  if (version !== null && !isReleaseVersion(version)) return plain(404, "No such version.")

  const client = createSupabaseAdminClient()
  const admin = client as unknown as Db
  if (!(await withinRateLimit(admin, "plugin-download", headers, 60, 900)))
    return plain(429, "Too many downloads. Try again in a few minutes.")

  const releases = await liveReleases(admin)
  const release =
    version === null
      ? pickRelease(releases, { channel: "stable" })
      : (releases.find((r) => r.version === version) ?? null)
  if (!release) return plain(404, "No such version.")

  const { data: blob, error } = await client.storage
    .from(RELEASES_BUCKET)
    .download(release.zip_path)
  if (error || !blob) {
    console.error("[wp-connector] release download failed", release.version, error?.message)
    return plain(502, "The file couldn't be read. Try again in a minute.")
  }
  const bytes = Buffer.from(await blob.arrayBuffer())
  if (createHash("sha384").update(bytes).digest("hex") !== release.sha384) {
    console.error("[wp-connector] release file doesn't match its hash", release.version)
    return plain(500, "The file couldn't be read.")
  }

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/zip",
      "content-length": String(bytes.length),
      "content-disposition": 'attachment; filename="leadmaker-connector.zip"',
      "x-content-type-options": "nosniff",
      "x-lmc-version": release.version,
      // Short: a yanked release must stop being served quickly.
      "cache-control": "public, max-age=300",
    },
  })
}
