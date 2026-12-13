"use client"

import { Ellipsis, House, MapPin, Plus } from "@/components/icons"
import { useEffect, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { CountryPicker } from "@/components/common/country-picker"
import { StatusTag } from "@/components/common/status"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { countryName } from "@/lib/countries"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import { searchLocations, type LocationOption } from "../actions"
import { ENGINE_META, ENGINES, LOOKUP_COST_USD, type Engine } from "../constants"
import { defaultLanguage, LABS_LANGUAGES, LANGUAGE_NAMES, labsCovers, languageName } from "../labs-languages"
import {
  addLocation,
  makeHome,
  prepareCountry,
  removeLocation,
  setKeywordLocations,
  updateLocation,
  type CountryPlaces,
} from "../market-actions"
import type { Market } from "../markets"
import { placeShort } from "../place-names"
import { formatUsd } from "./bits"

/**
 * Settings → "Where we search from": the home location plus up to 9 more, each with its own
 * engines and language (docs/plans/rankings-countries/04-settings.md).
 */

const MAX_LOCATIONS = 10
const WEEKS_PER_MONTH = 52 / 12

const lookupCost = (engines: Engine[]) => engines.reduce((sum, e) => sum + LOOKUP_COST_USD[e], 0)
const fullName = (name: string) => name.split(",").join(", ")

type KeywordLite = { id: string; phrase: string }

export function LocationsCard({
  clientId,
  markets,
  keywords,
  keywordMarkets,
}: {
  clientId: string
  markets: Market[]
  keywords: KeywordLite[]
  keywordMarkets: Record<string, string[]>
}) {
  const [adding, setAdding] = useState(false)
  const home = markets.find((m) => m.isHome) ?? null
  const lookups = markets.reduce((sum, m) => sum + m.keywords * m.engines.length, 0)
  const monthly = markets.reduce((sum, m) => sum + m.keywords * lookupCost(m.engines), 0) * WEEKS_PER_MONTH
  const full = markets.length >= MAX_LOCATIONS

  return (
    <section className="flex flex-col gap-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-[15px] font-semibold">Where we search from</h2>
          <p className="max-w-[72ch] text-sm text-muted-foreground">
            Google and Maps results depend on where the searcher is, so every check runs as a phone in
            each place. Add every country or city where the client wants customers; the first one is
            the home location. The client&apos;s own address isn&apos;t used.
          </p>
        </div>
        <Button variant="outline" onClick={() => setAdding(true)} disabled={full}>
          <Plus />
          Add location
        </Button>
      </div>

      {markets.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-warning">
          <MapPin className="size-4" aria-hidden />
          Choose a search location. Nothing is checked until one is added; the first becomes home.
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {markets.map((m) => (
            <LocationRow
              key={m.id}
              clientId={clientId}
              market={m}
              keywords={keywords}
              keywordMarkets={keywordMarkets}
              several={markets.length > 1}
            />
          ))}
        </ul>
      )}

      {markets.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          Each week: {formatNumber(keywords.length)} keyword{keywords.length === 1 ? "" : "s"},{" "}
          {formatNumber(markets.length)} location{markets.length === 1 ? "" : "s"}, {formatNumber(lookups)} lookups,
          about {formatUsd(monthly)} a month.
          {full && " That's the most locations a client can have."}
        </p>
      )}

      {/* The first location becomes home (add_rank_market), so the dialog must open without one. */}
      <AddLocationDialog
        open={adding}
        onOpenChange={setAdding}
        clientId={clientId}
        homeLanguage={home?.language ?? "en"}
        keywordCount={keywords.length}
        first={!home}
      />
    </section>
  )
}

function LocationRow({
  clientId,
  market,
  keywords,
  keywordMarkets,
  several,
}: {
  clientId: string
  market: Market
  keywords: KeywordLite[]
  keywordMarkets: Record<string, string[]>
  several: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [changing, setChanging] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const country = countryName(market.countryIso)
  const isCountry = market.locationName.split(",").length === 1

  const save = (input: Parameters<typeof updateLocation>[1], done: string) =>
    startTransition(async () => {
      const r = await updateLocation(market.id, input)
      if (!r.ok) return void toast.error(r.error)
      toast.success(done)
    })

  const toggleEngine = (e: Engine, on: boolean) => {
    const next = on ? [...new Set([...market.engines, e])] : market.engines.filter((x) => x !== e)
    if (next.length === 0) return void toast.error("Check at least one search engine.")
    save({ engines: next }, `${ENGINE_META[e].label} ${on ? "added" : "removed"} for ${placeShort(market.locationName)}`)
  }

  return (
    <li className="flex flex-col gap-3 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{isCountry ? country : fullName(market.locationName)}</span>
            {market.isHome && (
              <StatusTag tone="info">
                <House className="size-3" aria-hidden />
                Home
              </StatusTag>
            )}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {isCountry ? "The whole country" : country} · mobile ·{" "}
            {formatNumber(market.keywords)} of {formatNumber(keywords.length)} keywords
            {market.keywords > 0 ? ` · ${formatNumber(market.keywords * market.engines.length)} lookups a week` : ""}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`Options for ${placeShort(market.locationName)}`} disabled={pending}>
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setChanging(true)}>Change place</DropdownMenuItem>
            {several && <DropdownMenuItem onSelect={() => setChoosing(true)}>Choose keywords</DropdownMenuItem>}
            {!market.isHome && (
              <DropdownMenuItem
                onSelect={() =>
                  startTransition(async () => {
                    const r = await makeHome(market.id)
                    if (!r.ok) return void toast.error(r.error)
                    toast.success(`${placeShort(market.locationName)} is now the home location`)
                  })
                }
              >
                Make home
              </DropdownMenuItem>
            )}
            {!market.isHome && (
              <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(true)}>
                Remove
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <legend className="sr-only">Search engines for {placeShort(market.locationName)}</legend>
          {ENGINES.map((e) => {
            const noBing = e === "bing" && market.bingLocationCode === null
            return (
              <Label
                key={e}
                className={cn("flex items-center gap-1.5 text-[13px] font-normal", noBing && "text-muted-foreground")}
                title={noBing ? "Bing has no results for this place." : undefined}
              >
                <Checkbox
                  checked={market.engines.includes(e) && !noBing}
                  disabled={pending || noBing}
                  onCheckedChange={(v) => toggleEngine(e, Boolean(v))}
                />
                {ENGINE_META[e].short}
              </Label>
            )
          })}
        </fieldset>
        <LanguageSelect
          id={`lang-${market.id}`}
          countryIso={market.countryIso}
          value={market.language}
          disabled={pending}
          onChange={(v) => save({ language: v }, `Language set to ${languageName(v)}`)}
          compact
        />
      </div>
      {!labsCovers(market.countryIso, market.language) && (
        <p className="text-[13px] text-muted-foreground">
          Search volumes and keyword research aren&apos;t available for {languageName(market.language)} in {country}.
          Rankings are still checked.
        </p>
      )}

      <ChangePlaceDialog open={changing} onOpenChange={setChanging} market={market} />
      {several && (
        <ChooseKeywordsDialog
          open={choosing}
          onOpenChange={setChoosing}
          clientId={clientId}
          market={market}
          keywords={keywords}
          keywordMarkets={keywordMarkets}
        />
      )}
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop checking from {placeShort(market.locationName)}?</AlertDialogTitle>
            <AlertDialogDescription>
              Weekly checks there stop. The history stays. Keywords checked only there move to the home
              location.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                startTransition(async () => {
                  const r = await removeLocation(market.id)
                  if (!r.ok) return void toast.error(r.error)
                  toast.success(`Stopped checking from ${placeShort(market.locationName)}`)
                })
              }
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  )
}

function LanguageSelect({
  id,
  countryIso,
  value,
  onChange,
  disabled,
  compact = false,
}: {
  id: string
  countryIso: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  compact?: boolean
}) {
  const labs = LABS_LANGUAGES[countryIso.toUpperCase()] ?? []
  const others = Object.keys(LANGUAGE_NAMES)
    .filter((c) => !labs.includes(c))
    .sort((a, b) => languageName(a).localeCompare(languageName(b)))
  if (!labs.includes(value) && !others.includes(value)) others.unshift(value)
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} size={compact ? "sm" : "default"} className={compact ? "w-40" : "w-full"} aria-label="Language">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {labs.length > 0 && (
          <SelectGroup>
            <SelectLabel>With search volumes here</SelectLabel>
            {labs.map((c) => (
              <SelectItem key={c} value={c}>
                {languageName(c)}
              </SelectItem>
            ))}
          </SelectGroup>
        )}
        {labs.length > 0 && <SelectSeparator />}
        <SelectGroup>
          <SelectLabel>Rankings only</SelectLabel>
          {others.map((c) => (
            <SelectItem key={c} value={c}>
              {languageName(c)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

/** A country, then the whole country or a city or region in it. */
function PlacePicker({
  countryIso,
  onCountry,
  place,
  onPlace,
}: {
  countryIso: string
  onCountry: (iso: string) => void
  place: LocationOption | null
  onPlace: (p: LocationOption | null) => void
}) {
  const [prepared, setPrepared] = useState<CountryPlaces | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [preparing, startPrepare] = useTransition()
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<LocationOption[]>([])
  const [searching, startSearch] = useTransition()
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!countryIso) return
    startPrepare(async () => {
      setProblem(null)
      setPrepared(null)
      const r = await prepareCountry(countryIso)
      if (!r.ok) return setProblem(r.error)
      setPrepared(r.data!)
    })
  }, [countryIso])

  useEffect(() => {
    window.clearTimeout(timer.current)
    if (!prepared || query.trim().length < 2) return
    timer.current = window.setTimeout(() => {
      startSearch(async () => setResults(await searchLocations(query, prepared.iso)))
    }, 250)
    return () => window.clearTimeout(timer.current)
  }, [query, prepared])

  const whole = prepared?.whole ?? null
  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="loc-country">Country</FieldLabel>
        <CountryPicker
          id="loc-country"
          value={countryIso}
          onChange={(iso) => {
            onCountry(iso)
            onPlace(null)
            setQuery("")
            setResults([])
          }}
        />
        {preparing && <FieldDescription>Getting the places for {countryName(countryIso)}…</FieldDescription>}
        {problem && <FieldError>{problem}</FieldError>}
      </Field>

      {prepared && (
        <Field>
          <FieldLabel htmlFor="loc-place">Place</FieldLabel>
          <div className="flex flex-col gap-1.5">
            {whole && (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox
                  checked={place?.code === whole.code}
                  onCheckedChange={(v) => onPlace(v ? { code: whole.code, name: whole.name, type: "Country" } : null)}
                />
                The whole country ({countryName(prepared.iso)})
              </Label>
            )}
            <Input
              id="loc-place"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (e.target.value.trim().length < 2) setResults([])
              }}
              placeholder="Or type a city or region, e.g. Toronto"
              autoComplete="off"
            />
            <FieldDescription>
              {searching
                ? "Searching…"
                : query.trim().length >= 2 && results.length === 0
                  ? "No places found with that name."
                  : place && place.code !== whole?.code
                    ? `Picked: ${fullName(place.name)}`
                    : "Cities, counties and regions in this country."}
            </FieldDescription>
          </div>
          {results.length > 0 && (
            <ul className="flex max-h-56 flex-col divide-y overflow-y-auto rounded-lg border">
              {results.map((o) => (
                <li key={o.code}>
                  <button
                    type="button"
                    onClick={() => {
                      onPlace(o)
                      setQuery("")
                      setResults([])
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted/60",
                      place?.code === o.code && "bg-brand-soft",
                    )}
                  >
                    <span>{fullName(o.name)}</span>
                    <span className="text-xs text-muted-foreground">{o.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Field>
      )}
    </div>
  )
}

function AddLocationDialog({
  open,
  onOpenChange,
  clientId,
  homeLanguage,
  keywordCount,
  first,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  homeLanguage: string
  keywordCount: number
  /** No location yet: this one becomes home, and Maps is on by default (local clients). */
  first: boolean
}) {
  const startEngines: Engine[] = first ? ["google", "google_maps", "bing"] : ["google", "bing"]
  const [countryIso, setCountryIso] = useState("")
  const [place, setPlace] = useState<LocationOption | null>(null)
  const [engines, setEngines] = useState<Engine[]>(startEngines)
  const [language, setLanguage] = useState(homeLanguage)
  const [checkAll, setCheckAll] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const reset = () => {
    setCountryIso("")
    setPlace(null)
    setEngines(startEngines)
    setLanguage(homeLanguage)
    setCheckAll(true)
    setError(null)
  }
  const keywordsHere = checkAll ? keywordCount : 0
  const lookups = keywordsHere * engines.length
  const monthly = keywordsHere * lookupCost(engines) * WEEKS_PER_MONTH

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) reset()
      }}
    >
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{first ? "Add the home location" : "Add a location"}</DialogTitle>
          <DialogDescription>
            {first
              ? "The country or city where the client wants customers most. All keywords are checked from here, and checks start on the client's weekly day."
              : "Check the client's keywords from another country, or from a city in it. Results and changes are kept apart for each location."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <PlacePicker
            countryIso={countryIso}
            onCountry={(iso) => {
              setCountryIso(iso)
              setLanguage(defaultLanguage(iso, homeLanguage))
            }}
            place={place}
            onPlace={setPlace}
          />
          {place && (
            <>
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-sm font-medium">Search engines</legend>
                {ENGINES.map((e) => (
                  <Label key={e} className="flex items-center gap-2 font-normal">
                    <Checkbox
                      checked={engines.includes(e)}
                      onCheckedChange={(v) => setEngines((l) => (v ? [...new Set([...l, e])] : l.filter((x) => x !== e)))}
                    />
                    {ENGINE_META[e].label}
                  </Label>
                ))}
              </fieldset>
              <Field>
                <FieldLabel htmlFor="add-lang">Language</FieldLabel>
                <LanguageSelect id="add-lang" countryIso={countryIso} value={language} onChange={setLanguage} />
                <FieldDescription>
                  {labsCovers(countryIso, language)
                    ? "Search volumes and keyword research work in this language here."
                    : `Rankings are checked, but search volumes and research aren't available in ${languageName(language)} here.`}
                </FieldDescription>
              </Field>
              {!first && (
                <Label className="flex items-center gap-2 font-normal">
                  <Checkbox checked={checkAll} onCheckedChange={(v) => setCheckAll(Boolean(v))} />
                  Check all {formatNumber(keywordCount)} keywords here
                </Label>
              )}
              <p className="text-[13px] text-muted-foreground">
                {first
                  ? lookups > 0
                    ? `About ${engines.length} × ${formatNumber(keywordsHere)} = ${formatNumber(lookups)} lookups a week, about ${formatUsd(monthly)} a month. Checks run on the client's weekly day; use Check now for a first look sooner.`
                    : "Keywords you add on the Keywords tab are checked from here every week."
                  : lookups > 0
                    ? `Adds about ${engines.length} × ${formatNumber(keywordsHere)} = ${formatNumber(lookups)} lookups a week, about ${formatUsd(monthly)} a month. The first check starts in a few minutes.`
                    : "No keywords are checked here until you pick some (Choose keywords)."}
              </p>
            </>
          )}
          {error && <FieldError>{error}</FieldError>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!place || engines.length === 0 || pending}
            onClick={() =>
              startTransition(async () => {
                setError(null)
                const r = await addLocation(clientId, { locationCode: place!.code, engines, language, checkAll })
                if (!r.ok) return setError(r.error)
                toast.success(`Checking from ${placeShort(place!.name)}`)
                onOpenChange(false)
                reset()
              })
            }
          >
            {pending ? "Adding…" : "Add location"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ChangePlaceDialog({
  open,
  onOpenChange,
  market,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  market: Market
}) {
  const [countryIso, setCountryIso] = useState(market.countryIso)
  const [place, setPlace] = useState<LocationOption | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) {
          setCountryIso(market.countryIso)
          setPlace(null)
          setError(null)
        }
      }}
    >
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Change {placeShort(market.locationName)}</DialogTitle>
          <DialogDescription>
            Older checks keep the place they ran from. The next weekly check uses the new one.
          </DialogDescription>
        </DialogHeader>
        <PlacePicker countryIso={countryIso} onCountry={setCountryIso} place={place} onPlace={setPlace} />
        {error && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!place || place.code === market.locationCode || pending}
            onClick={() =>
              startTransition(async () => {
                setError(null)
                const r = await updateLocation(market.id, { locationCode: place!.code })
                if (!r.ok) return setError(r.error)
                toast.success(`Checking from ${placeShort(place!.name)} from the next check`)
                onOpenChange(false)
              })
            }
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Bulk: tick the keywords checked in one location. */
function ChooseKeywordsDialog({
  open,
  onOpenChange,
  clientId,
  market,
  keywords,
  keywordMarkets,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  clientId: string
  market: Market
  keywords: KeywordLite[]
  keywordMarkets: Record<string, string[]>
}) {
  const savedIds = keywords.filter((k) => keywordMarkets[k.id]?.includes(market.id)).map((k) => k.id)
  const [picked, setPicked] = useState<Set<string>>(new Set(savedIds))
  const [query, setQuery] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const q = query.trim().toLowerCase()
  const shown = q ? keywords.filter((k) => k.phrase.includes(q)) : keywords
  const toAdd = [...picked].filter((id) => !savedIds.includes(id))
  const toRemove = savedIds.filter((id) => !picked.has(id))

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (o) setPicked(new Set(savedIds))
        else {
          setQuery("")
          setError(null)
        }
      }}
    >
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Keywords checked in {placeShort(market.locationName)}</DialogTitle>
          <DialogDescription>
            Ticked keywords are checked here every week. A keyword always stays in at least one location.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a keyword"
            aria-label="Find a keyword"
            className="max-w-60"
          />
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setPicked(new Set([...picked, ...shown.map((k) => k.id)]))}>
              Tick all
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setPicked(new Set([...picked].filter((id) => !shown.some((k) => k.id === id))))}
            >
              Untick all
            </Button>
          </div>
        </div>
        <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-lg border">
          {shown.map((k) => (
            <li key={k.id}>
              <Label className="flex items-center gap-2 px-3 py-1.5 font-normal">
                <Checkbox
                  checked={picked.has(k.id)}
                  onCheckedChange={(v) =>
                    setPicked((s) => {
                      const next = new Set(s)
                      if (v) next.add(k.id)
                      else next.delete(k.id)
                      return next
                    })
                  }
                />
                {k.phrase}
              </Label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No keywords match.</li>}
        </ul>
        <p className="text-[13px] text-muted-foreground">
          {formatNumber(picked.size)} of {formatNumber(keywords.length)} ticked
          {toAdd.length || toRemove.length
            ? ` · ${[toAdd.length ? `${toAdd.length} to add` : "", toRemove.length ? `${toRemove.length} to remove` : ""].filter(Boolean).join(", ")}`
            : ""}
        </p>
        {error && <FieldError>{error}</FieldError>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || (!toAdd.length && !toRemove.length)}
            onClick={() =>
              startTransition(async () => {
                setError(null)
                if (toAdd.length) {
                  const r = await setKeywordLocations(clientId, toAdd, [market.id], "add")
                  if (!r.ok) return setError(r.error)
                }
                if (toRemove.length) {
                  const r = await setKeywordLocations(clientId, toRemove, [market.id], "remove")
                  if (!r.ok) return setError(r.error)
                }
                toast.success(toAdd.length ? "Saved. The new keywords are checked here in a few minutes." : "Saved")
                onOpenChange(false)
              })
            }
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
