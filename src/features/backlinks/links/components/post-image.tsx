"use client"

import { Download, ImageIcon } from "@/components/icons"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { CopyButton } from "../../manual/components/bits"
import { getPostImages, type PostImage } from "../actions"

/** The image a post goes out with, chosen from the client's own library. */
export function PostImagePicker({
  clientId,
  value,
  onChange,
  disabled,
}: {
  clientId: string
  value: string | null
  onChange: (id: string | null) => void
  disabled: boolean
}) {
  const [images, setImages] = useState<PostImage[] | null>(null)
  const [choosing, setChoosing] = useState(false)

  useEffect(() => {
    let off = false
    getPostImages(clientId)
      .then((r) => {
        if (off) return
        if (r.ok) setImages(r.data)
        else toast.error(r.error)
      })
      .catch(() => !off && toast.error("The images couldn't be loaded."))
    return () => {
      off = true
    }
  }, [clientId])

  if (!images) return <p className="text-[13px] text-muted-foreground">Loading the client&apos;s images…</p>
  if (images.length === 0)
    return (
      <p className="text-[13px] text-muted-foreground">
        This client has no images yet. Upload one under Content, in the media library.
      </p>
    )
  const image = images.find((i) => i.id === value) ?? null
  return (
    <div className="flex flex-col gap-3">
      {image && !choosing && (
        <div className="flex items-start gap-3">
          <Thumb image={image} className="size-24 shrink-0" />
          <div className="flex min-w-0 flex-col items-start gap-1.5">
            <p className="max-w-full truncate font-medium">{image.name}</p>
            {image.alt && (
              <p className="flex items-start gap-1 text-[13px] text-muted-foreground">
                <span className="line-clamp-2">{image.alt}</span>
                <CopyButton value={image.alt} label="the image text" />
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {image.previewUrl && (
                <Button asChild size="sm" variant="outline">
                  <a href={image.previewUrl} target="_blank" rel="noopener noreferrer">
                    <Download /> Open to save it
                  </a>
                </Button>
              )}
              {!disabled && (
                <Button size="sm" variant="ghost" onClick={() => setChoosing(true)}>
                  Change
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {!image && !choosing && (
        <Button size="sm" variant="outline" className="self-start" onClick={() => setChoosing(true)} disabled={disabled}>
          <ImageIcon /> Choose an image
        </Button>
      )}
      {choosing && (
        <>
          <ul className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-5" aria-label="The client's images">
            {images.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  aria-pressed={i.id === value}
                  aria-label={i.alt ?? i.name}
                  title={i.name}
                  onClick={() => {
                    setChoosing(false)
                    onChange(i.id)
                  }}
                  className="block w-full rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
                >
                  <Thumb image={i} className={cn("w-full", i.id === value && "border-primary")} />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setChoosing(false)}>
              Cancel
            </Button>
            {value && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setChoosing(false)
                  onChange(null)
                }}
              >
                No image
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Thumb({ image, className }: { image: PostImage; className?: string }) {
  return (
    <span className={cn("grid aspect-square place-items-center overflow-hidden rounded-md border bg-muted", className)}>
      {image.previewUrl ? (
        // Signed Storage URLs: next/image can't optimise them.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.previewUrl} alt={image.alt ?? ""} className="size-full object-cover" loading="lazy" />
      ) : (
        <ImageIcon className="size-5 text-muted-foreground" aria-hidden />
      )}
    </span>
  )
}
