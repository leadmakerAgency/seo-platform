"use client"

import { useState } from "react"

import { cn } from "@/lib/utils"
import { avatarUrl, clientInitials } from "../avatar"

const SIZES = {
  xs: "size-6 rounded-md text-[10px]",
  sm: "size-8 rounded-md text-[11px]",
  lg: "size-16 rounded-lg text-lg",
} as const

/**
 * A client's profile picture, or its two letters when there's none (or it can't load).
 * `path` is `clients.avatar_path`. Decorative: the client's name is always shown next to it.
 */
export function ClientAvatar({
  name,
  path,
  size = "xs",
  className,
}: {
  name: string | null | undefined
  path: string | null | undefined
  size?: keyof typeof SIZES
  className?: string
}) {
  const src = avatarUrl(path)
  const [failed, setFailed] = useState<string | null>(null)
  const showImage = src !== null && failed !== src

  return (
    <span
      aria-hidden
      data-slot="client-avatar"
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden bg-brand-soft font-semibold text-brand",
        SIZES[size],
        className,
      )}
    >
      {showImage ? (
        // A same-origin route behind the session: next/image can't fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          className="size-full object-cover"
          onError={() => setFailed(src)}
        />
      ) : (
        clientInitials(name)
      )}
    </span>
  )
}
