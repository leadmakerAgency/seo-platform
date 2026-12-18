import assert from "node:assert/strict"
import { test } from "node:test"

import { avatarUrl, clientInitials, isAvatarPath, sniffAvatarType } from "@/features/clients/avatar"

const client = "0b6f6c1e-2f0a-4c55-9d3e-1a2b3c4d5e6f"
const file = "7c9e6679-7425-40de-944b-e07fc1f90ae7"

test("only '<client>/<uuid>.<ext>' paths are pictures", () => {
  assert.equal(isAvatarPath(`${client}/${file}.webp`), true)
  assert.equal(isAvatarPath(`${client}/${file}.jpg`), true)
  assert.equal(isAvatarPath(`${client}/${file}.png`), true)
  assert.equal(isAvatarPath(`${client}/${file}.webp`, client), true)
  assert.equal(isAvatarPath(`${client}/${file}.webp`, file), false)
  for (const bad of [
    null,
    undefined,
    "",
    `${client}/${file}.gif`,
    `${client}/${file}.svg`,
    `${client}/../${file}.png`,
    `../${client}/${file}.png`,
    `${client}/${file}.png?x=1`,
    `${client}/sub/${file}.png`,
    `${client.toUpperCase()}/${file}.png`,
  ]) {
    assert.equal(isAvatarPath(bad), false, String(bad))
  }
})

test("the display URL encodes the path and is null without one", () => {
  assert.equal(avatarUrl(null), null)
  assert.equal(avatarUrl("not/a-path.png"), null)
  assert.equal(avatarUrl(`${client}/${file}.webp`), `/api/clients/avatar?path=${client}%2F${file}.webp`)
})

test("the type comes from the bytes, not the name", () => {
  const bytes = (...b) => new Uint8Array(b)
  assert.equal(sniffAvatarType(bytes(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg")
  assert.equal(sniffAvatarType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)), "image/png")
  const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")
  assert.equal(sniffAvatarType(webp), "image/webp")
  // GIF, SVG, HTML and truncated headers are refused.
  assert.equal(sniffAvatarType(new TextEncoder().encode("GIF89a")), null)
  assert.equal(sniffAvatarType(new TextEncoder().encode("<svg xmlns=")), null)
  assert.equal(sniffAvatarType(new TextEncoder().encode("<html>")), null)
  assert.equal(sniffAvatarType(new TextEncoder().encode("RIFF\0\0\0\0WAVE")), null)
  assert.equal(sniffAvatarType(bytes(0x89, 0x50)), null)
  assert.equal(sniffAvatarType(bytes()), null)
})

test("initials stay the first two letters", () => {
  assert.equal(clientInitials("Acme Plumbing"), "AC")
  assert.equal(clientInitials("  zed"), "ZE")
  assert.equal(clientInitials(undefined), "")
})
