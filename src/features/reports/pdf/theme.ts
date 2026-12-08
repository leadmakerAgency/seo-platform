import "server-only"

import { readFileSync } from "node:fs"
import path from "node:path"

import { Font } from "@react-pdf/renderer"

/**
 * The PDF's colours and fonts. A PDF can't read the app's CSS variables, so these are the light
 * theme's tokens (src/app/globals.css) converted to hex once. Keep them in step with the tokens.
 */
export const C = {
  ink: "#171930", // --foreground
  muted: "#5d5f72", // --muted-foreground
  border: "#e0e0e8", // --border
  panel: "#efeff6", // --muted
  card: "#ffffff",
  brand: "#7224c0", // --brand
  brandSoft: "#f1ecfd", // --brand-soft
  chart: "#7c28d1", // --chart-1
  success: "#077649",
  danger: "#be222a",
} as const

/** Band fills: one hue, darker = better (the web view uses chart-1 at the same strengths). */
export const BAND_OPACITY = { top3: 1, top10: 0.75, top20: 0.5, top50: 0.3, top100: 0.15, notRanked: 0 } as const

const fontDir = () => path.join(process.cwd(), "public", "fonts", "report")

let registered = false

/** IBM Plex Sans for text and Schibsted Grotesk for headings, the app's own fonts (OFL). */
export function registerFonts() {
  if (registered) return
  const dir = fontDir()
  Font.register({
    family: "Plex",
    fonts: [
      { src: path.join(dir, "ibm-plex-sans-latin-400-normal.woff"), fontWeight: 400 },
      { src: path.join(dir, "ibm-plex-sans-latin-500-normal.woff"), fontWeight: 500 },
      { src: path.join(dir, "ibm-plex-sans-latin-600-normal.woff"), fontWeight: 600 },
    ],
  })
  Font.register({
    family: "Grotesk",
    fonts: [
      { src: path.join(dir, "schibsted-grotesk-latin-600-normal.woff"), fontWeight: 600 },
      { src: path.join(dir, "schibsted-grotesk-latin-700-normal.woff"), fontWeight: 700 },
    ],
  })
  // Words aren't hyphenated; very long ones (URLs) may break every 16 characters.
  Font.registerHyphenationCallback((word) => (word.length > 24 ? word.match(/.{1,16}/g) ?? [word] : [word]))
  registered = true
}

let logoData: Buffer | null = null

/** The LeadMaker logo as bytes (a Windows path would be read as a URL). */
export function logo() {
  logoData ??= readFileSync(path.join(process.cwd(), "src", "components", "brand", "leadmaker-logo.png"))
  return { data: logoData, format: "png" as const }
}
