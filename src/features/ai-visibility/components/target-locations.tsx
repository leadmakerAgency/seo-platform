"use client"

import { MapPin, X } from "@/components/icons"

import { ChipsInput } from "@/components/common/chips-input"
import { CountryPicker } from "@/components/common/country-picker"
import { countryName } from "@/lib/countries"

export const MAX_TARGET_COUNTRIES = 3
export const MAX_TARGET_PLACES = 10

/**
 * AI visibility's own target locations: the countries questions are asked from (1–3) and the
 * cities or areas to name in suggested questions. Picked here by a person, never taken from the
 * client's address or another page (docs/plans/target-locations/00-plan.md).
 */
export function TargetLocationsFields({
  idPrefix,
  countries,
  places,
  onCountries,
  onPlaces,
  disabled = false,
  /** Active questions per country, to warn before one is removed. */
  questionsByCountry,
}: {
  idPrefix: string
  countries: string[]
  places: string[]
  onCountries: (next: string[]) => void
  onPlaces: (next: string[]) => void
  disabled?: boolean
  questionsByCountry?: Record<string, number>
}) {
  const full = countries.length >= MAX_TARGET_COUNTRIES
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${idPrefix}-country`} className="text-sm font-medium">
          Countries
        </label>
        {countries.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-warning">
            <MapPin className="size-4" aria-hidden />
            Choose a target country. Nothing is asked until one is picked.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {countries.map((c, i) => (
              <li key={c} className="flex items-center gap-1.5 rounded-md border bg-card py-1 pr-1 pl-3 text-sm">
                <span>{countryName(c)}</span>
                {i === 0 && countries.length > 1 && <span className="text-xs text-muted-foreground">first</span>}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onCountries(countries.filter((x) => x !== c))}
                  aria-label={`Remove ${countryName(c)}`}
                  className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {!disabled && !full && (
          <div className="max-w-xs">
            <CountryPicker
              id={`${idPrefix}-country`}
              value=""
              onChange={(code) => {
                const iso = code.toUpperCase()
                if (/^[A-Z]{2}$/.test(iso) && !countries.includes(iso)) onCountries([...countries, iso])
              }}
            />
          </div>
        )}
        <p className="max-w-[72ch] text-xs text-muted-foreground">
          Up to {MAX_TARGET_COUNTRIES}. Each question is asked as if from one of them: where the client wants
          customers, which can be different from where the business is.
        </p>
        {questionsByCountry && <RemovedNote countries={countries} questionsByCountry={questionsByCountry} />}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${idPrefix}-places`} className="text-sm font-medium">
          Cities or areas to name in questions <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        {disabled ? (
          <p className="text-sm text-muted-foreground">{places.length ? places.join(", ") : "None"}</p>
        ) : (
          <ChipsInput
            id={`${idPrefix}-places`}
            values={places}
            onChange={onPlaces}
            max={MAX_TARGET_PLACES}
            maxLength={80}
            placeholder="Phoenix, Scottsdale"
          />
        )}
        <p className="max-w-[72ch] text-xs text-muted-foreground">
          For clients with local customers: suggested questions name these places (&quot;best roofer in
          Phoenix&quot;). Leave empty for national or online clients.
        </p>
      </div>
    </div>
  )
}

/** Says what happens to the questions of a country that was taken out. */
function RemovedNote({ countries, questionsByCountry }: { countries: string[]; questionsByCountry: Record<string, number> }) {
  const gone = Object.entries(questionsByCountry).filter(([c, n]) => n > 0 && !countries.includes(c))
  if (!gone.length || !countries.length) return null
  const total = gone.reduce((sum, [, n]) => sum + n, 0)
  return (
    <p className="max-w-[72ch] rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-xs">
      {total} {total === 1 ? "question is" : "questions are"} asked from {gone.map(([c]) => countryName(c)).join(" and ")}. After
      saving {total === 1 ? "it is" : "they are"} asked from {countryName(countries[0])} instead (a question already asked there
      is archived).
    </p>
  )
}
