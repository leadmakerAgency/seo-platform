import Image from "next/image"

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
