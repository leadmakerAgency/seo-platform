/** "Toronto,Ontario,Canada" → "Toronto, Canada"; a country stays as it is. */
export function placeLabel(locationName: string): string {
  const parts = locationName.split(",").map((p) => p.trim()).filter(Boolean)
  return parts.length > 1 ? `${parts[0]}, ${parts.at(-1)}` : (parts[0] ?? locationName)
}

/** The short name for chips and headings: "Toronto", "Canada". */
export const placeShort = (locationName: string) => locationName.split(",")[0]?.trim() || locationName
