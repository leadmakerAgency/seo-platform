"use client"

import { Camera, ImagePlus, LoaderCircle, Trash2 } from "@/components/icons"
import { useRef, useTransition } from "react"
import { toast } from "sonner"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { AVATAR_PICK_MAX_BYTES, AVATAR_SIZE } from "../avatar"
import { removeClientAvatar, setClientAvatar } from "../avatar-actions"
import { ClientAvatar } from "./client-avatar"

const PICKABLE = ["image/jpeg", "image/png", "image/webp", "image/gif"]

/**
 * The browser crops the picked image to a centred square of AVATAR_SIZE pixels (WebP, or JPEG
 * where the browser can't write WebP), so what is sent is small and the same shape everywhere.
 * The server checks the result again (type by its bytes, 2 MB).
 */
async function squareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const out = Math.min(AVATAR_SIZE, side)
    const canvas = document.createElement("canvas")
    canvas.width = out
    canvas.height = out
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("no canvas")
    ctx.imageSmoothingQuality = "high"
    const sx = (bitmap.width - side) / 2
    const sy = (bitmap.height - side) / 2
    const encode = (type: string, quality: number) =>
      new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality))

    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out)
    const webp = await encode("image/webp", 0.9)
    if (webp?.type === "image/webp") return webp
    // No WebP encoder: JPEG has no transparency, so put the picture on white.
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, out, out)
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out)
    const jpeg = await encode("image/jpeg", 0.9)
    if (!jpeg) throw new Error("encode failed")
    return jpeg
  } finally {
    bitmap.close()
  }
}

/**
 * The client's picture on its Overview. Admins and managers (`canEdit`) can upload, change and
 * remove it; everyone else just sees it (or the initials).
 */
export function ClientAvatarEditor({
  clientId,
  name,
  path,
  canEdit,
}: {
  clientId: string
  name: string
  path: string | null
  canEdit: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()

  if (!canEdit) return <ClientAvatar name={name} path={path} size="lg" />

  function onPick(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = ""
    if (!file) return
    if (!PICKABLE.includes(file.type)) {
      toast.error("Use a JPG, PNG, WebP or GIF picture.")
      return
    }
    if (file.size > AVATAR_PICK_MAX_BYTES) {
      toast.error("The picture is larger than 10 MB.")
      return
    }
    startTransition(async () => {
      let blob: Blob
      try {
        blob = await squareImage(file)
      } catch {
        toast.error("Couldn't read that picture. Try another file.")
        return
      }
      const form = new FormData()
      form.set("file", blob, blob.type === "image/webp" ? "picture.webp" : "picture.jpg")
      try {
        const r = await setClientAvatar(clientId, form)
        if (r.ok) toast.success(path ? "Picture changed." : "Picture added.")
        else toast.error(r.error)
      } catch {
        toast.error("Couldn't upload the picture. Try again.")
      }
    })
  }

  function onRemove() {
    startTransition(async () => {
      const r = await removeClientAvatar(clientId)
      if (r.ok) toast.success("Picture removed. The initials show again.")
      else toast.error(r.error)
    })
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={PICKABLE.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => onPick(e.target.files?.[0])}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={pending}
          aria-label={path ? `Change ${name}'s picture` : `Add a picture for ${name}`}
          className={cn(
            "group/avatar relative shrink-0 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "disabled:cursor-progress",
          )}
        >
          <ClientAvatar name={name} path={path} size="lg" />
          <span
            className={cn(
              "absolute inset-0 grid place-items-center rounded-lg bg-foreground/55 text-background transition-opacity",
              pending ? "opacity-100" : "opacity-0 group-hover/avatar:opacity-100 group-focus-visible/avatar:opacity-100",
            )}
          >
            {pending ? <LoaderCircle className="size-5 animate-spin" /> : <Camera className="size-5" />}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => inputRef.current?.click()}>
            <ImagePlus />
            {path ? "Change picture" : "Upload picture"}
          </DropdownMenuItem>
          {path && (
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 />
              Remove picture
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
