import Image from "next/image"

import { cn } from "@/lib/utils"
import icon from "./leadmaker-icon.png"
import logo from "./leadmaker-logo.png"

/**
 * The LeadMaker header for pages clients see (onboarding wizard, requests
 * portal). Clients hired LeadMaker, so these pages never say Shockwave.
 * The logo is LeadMaker's own artwork (transparent PNG, trimmed).
 */
export function LeadMakerMark() {
  return (
    <Image
      src={logo}
      alt="LeadMaker"
      loading="eager"
      sizes="160px"
      className="h-10 w-auto select-none"
      draggable={false}
    />
  )
}

/** The LeadMaker symbol (cropped from the logo) on the same tile as PlatformMark. */
export function LeadMakerTile({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg border bg-background",
        className,
      )}
    >
      <Image
        src={icon}
        alt=""
        sizes="40px"
        className="h-[72%] w-auto select-none"
        draggable={false}
      />
    </span>
  )
}
