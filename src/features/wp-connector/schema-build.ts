/**
 * LocalBusiness JSON-LD from the client's business profile (docs/plans/wp-connector/08-redirects-schema.md),
 * and finding business schema another plugin already prints. Pure: no database or network, so
 * scripts/wp-connector-check.ts can test it.
 */

/** schema.org LocalBusiness types the team can choose (all are LocalBusiness or a subtype). */
export const BUSINESS_TYPES: { value: string; label: string }[] = [
  { value: "LocalBusiness", label: "Local business (general)" },
  { value: "HomeAndConstructionBusiness", label: "Home services and construction" },
  { value: "GeneralContractor", label: "General contractor" },
  { value: "Plumber", label: "Plumber" },
  { value: "Electrician", label: "Electrician" },
  { value: "HVACBusiness", label: "Heating and air conditioning" },
  { value: "RoofingContractor", label: "Roofing contractor" },
  { value: "HousePainter", label: "Painter" },
  { value: "Locksmith", label: "Locksmith" },
  { value: "MovingCompany", label: "Moving company" },
  { value: "ProfessionalService", label: "Professional service" },
  { value: "LegalService", label: "Legal service" },
  { value: "Attorney", label: "Attorney" },
  { value: "AccountingService", label: "Accountant" },
  { value: "FinancialService", label: "Financial service" },
  { value: "InsuranceAgency", label: "Insurance agency" },
  { value: "RealEstateAgent", label: "Real estate agent" },
  { value: "MedicalBusiness", label: "Medical practice" },
  { value: "Dentist", label: "Dentist" },
  { value: "Physician", label: "Physician" },
  { value: "AutomotiveBusiness", label: "Automotive business" },
  { value: "AutoRepair", label: "Auto repair" },
  { value: "AutoDealer", label: "Car dealer" },
  { value: "HealthAndBeautyBusiness", label: "Health and beauty" },
  { value: "BeautySalon", label: "Beauty salon" },
  { value: "HairSalon", label: "Hair salon" },
  { value: "DaySpa", label: "Day spa" },
  { value: "ExerciseGym", label: "Gym" },
  { value: "FoodEstablishment", label: "Food and drink" },
  { value: "Restaurant", label: "Restaurant" },
  { value: "CafeOrCoffeeShop", label: "Café" },
  { value: "Store", label: "Shop" },
  { value: "HomeGoodsStore", label: "Home goods store" },
  { value: "ChildCare", label: "Child care" },
  { value: "EmploymentAgency", label: "Employment agency" },
  { value: "TravelAgency", label: "Travel agency" },
]

const TYPE_SET = new Set(BUSINESS_TYPES.map((t) => t.value))

export const isBusinessType = (v: unknown): v is string => typeof v === "string" && TYPE_SET.has(v)

/** A sensible type from the profile's main category ("Pool cleaning service" → home services). */
export function guessBusinessType(category: string | null | undefined): string {
  const c = (category ?? "").toLowerCase()
  const rules: [RegExp, string][] = [
    [/plumb/, "Plumber"],
    [/electric/, "Electrician"],
    [/hvac|heating|air condition|furnace/, "HVACBusiness"],
    [/roof/, "RoofingContractor"],
    [/paint/, "HousePainter"],
    [/locksmith/, "Locksmith"],
    [/mov(ing|ers)\b/, "MovingCompany"],
    [/dent(ist|al)/, "Dentist"],
    [/doctor|physician|clinic|medical/, "MedicalBusiness"],
    [/attorney|lawyer|law firm/, "Attorney"],
    [/legal/, "LegalService"],
    [/account|bookkeep|tax prep/, "AccountingService"],
    [/insurance/, "InsuranceAgency"],
    [/real estate|realtor/, "RealEstateAgent"],
    [/auto repair|mechanic|car repair|body shop/, "AutoRepair"],
    [/car dealer|auto dealer/, "AutoDealer"],
    [/hair/, "HairSalon"],
    [/spa\b/, "DaySpa"],
    [/salon|beauty|nail/, "BeautySalon"],
    [/gym|fitness/, "ExerciseGym"],
    [/caf[eé]|coffee/, "CafeOrCoffeeShop"],
    [/restaurant|pizz|grill|diner/, "Restaurant"],
    [/contractor|construction|remodel|renovat|builder/, "GeneralContractor"],
    [/pool|landscap|lawn|clean|pest|handyman|fenc|garage door|window|floor|concrete|pav/, "HomeAndConstructionBusiness"],
    [/store|shop|boutique/, "Store"],
  ]
  for (const [re, type] of rules) if (re.test(c)) return type
  return "LocalBusiness"
}

export type BusinessProfile = {
  business_name: string | null
  legal_name: string | null
  phone: string | null
  public_email: string | null
  street: string | null
  city: string | null
  region: string | null
  postal_code: string | null
  country_code: string | null
  service_area_business: boolean
  service_areas: string[]
  primary_category: string | null
  services: string[]
  hours: unknown
  year_founded: number | null
  description: string | null
}

export type SchemaGap = { field: string; label: string; required: boolean }

export type BuiltSchema = {
  /** Null when something required is missing. */
  schema: Record<string, unknown> | null
  gaps: SchemaGap[]
}

const DAYS: [string, string][] = [
  ["mon", "Monday"],
  ["tue", "Tuesday"],
  ["wed", "Wednesday"],
  ["thu", "Thursday"],
  ["fri", "Friday"],
  ["sat", "Saturday"],
  ["sun", "Sunday"],
]
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/

/** Opening hours as schema.org specifications, days with the same hours grouped. */
export function openingHours(hours: unknown): Record<string, unknown>[] {
  if (!hours || typeof hours !== "object" || Array.isArray(hours)) return []
  const groups = new Map<string, { days: string[]; opens: string; closes: string }>()
  for (const [key, day] of DAYS) {
    const slots = (hours as Record<string, unknown>)[key]
    if (!Array.isArray(slots)) continue
    for (const slot of slots.slice(0, 4)) {
      const s = (slot && typeof slot === "object" ? slot : {}) as { open?: unknown; close?: unknown }
      const opens = typeof s.open === "string" && TIME.test(s.open) ? s.open : null
      const close = s.close === "24:00" ? "23:59" : s.close
      const closes = typeof close === "string" && TIME.test(close) ? close : null
      if (!opens || !closes) continue
      const k = `${opens}-${closes}`
      const g = groups.get(k)
      if (g) g.days.push(day)
      else groups.set(k, { days: [day], opens, closes })
    }
  }
  return [...groups.values()].map((g) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: g.days,
    opens: g.opens,
    closes: g.closes,
  }))
}

const text = (v: string | null | undefined, max = 300) => {
  const t = (v ?? "").replace(/\s+/g, " ").trim()
  return t ? t.slice(0, max) : null
}

/**
 * The JSON-LD for the site at `homeUrl`. Google needs a name and an address; the rest is
 * recommended. A service-area business shows no street address (as on Google Business Profile).
 */
export function buildLocalBusiness(
  p: BusinessProfile | null,
  opts: { type: string; homeUrl: string; clientName: string; sameAs?: string[] },
): BuiltSchema {
  const gaps: SchemaGap[] = []
  const home = opts.homeUrl.replace(/\/+$/, "")
  const name = text(p?.business_name) ?? text(opts.clientName)
  const sab = p?.service_area_business ?? false
  const street = sab ? null : text(p?.street, 200)
  const city = text(p?.city, 120)
  const areas = (p?.service_areas ?? []).map((a) => text(a, 120)).filter((a): a is string => !!a)

  if (!name) gaps.push({ field: "business_name", label: "Business name", required: true })
  if (!sab && !street) gaps.push({ field: "street", label: "Street address", required: true })
  if (!city) gaps.push({ field: "city", label: "City", required: true })
  if (sab && areas.length === 0)
    gaps.push({ field: "service_areas", label: "Service areas", required: false })
  if (!text(p?.region)) gaps.push({ field: "region", label: "State or region", required: false })
  if (!text(p?.postal_code, 20))
    gaps.push({ field: "postal_code", label: "Postal code", required: false })
  if (!p?.country_code) gaps.push({ field: "country_code", label: "Country", required: false })
  if (!text(p?.phone, 40)) gaps.push({ field: "phone", label: "Phone", required: false })
  const hours = openingHours(p?.hours)
  if (hours.length === 0) gaps.push({ field: "hours", label: "Opening hours", required: false })

  if (gaps.some((g) => g.required)) return { schema: null, gaps }

  const address: Record<string, unknown> = { "@type": "PostalAddress" }
  if (street) address.streetAddress = street
  address.addressLocality = city
  if (text(p?.region)) address.addressRegion = text(p?.region)
  if (text(p?.postal_code, 20)) address.postalCode = text(p?.postal_code, 20)
  if (p?.country_code && /^[A-Z]{2}$/.test(p.country_code)) address.addressCountry = p.country_code

  const sameAs = [
    ...new Set(
      (opts.sameAs ?? []).filter((u) => /^https:\/\/[^\s]+$/.test(u) && u.length <= 500),
    ),
  ].slice(0, 10)
  const services = (p?.services ?? [])
    .map((s) => text(s, 120))
    .filter((s): s is string => !!s)
    .slice(0, 20)

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": isBusinessType(opts.type) ? opts.type : "LocalBusiness",
    "@id": `${home}/#lmc-business`,
    name,
    url: `${home}/`,
  }
  if (text(p?.legal_name, 160) && text(p?.legal_name, 160) !== name)
    schema.legalName = text(p?.legal_name, 160)
  if (text(p?.description, 2000)) schema.description = text(p?.description, 2000)
  if (text(p?.phone, 40)) schema.telephone = text(p?.phone, 40)
  if (text(p?.public_email, 254)) schema.email = text(p?.public_email, 254)
  schema.address = address
  if (areas.length) schema.areaServed = areas.slice(0, 30)
  if (hours.length) schema.openingHoursSpecification = hours
  if (p?.year_founded) schema.foundingDate = String(p.year_founded)
  if (services.length)
    schema.makesOffer = services.map((s) => ({
      "@type": "Offer",
      itemOffered: { "@type": "Service", name: s },
    }))
  if (sameAs.length) schema.sameAs = sameAs

  // The plugin keeps at most 20 KB; long descriptions are what make it big.
  if (JSON.stringify(schema).length > 15_000) {
    delete schema.makesOffer
    if (typeof schema.description === "string") schema.description = schema.description.slice(0, 500)
  }
  return { schema, gaps }
}

const BUSINESSY = new Set([...TYPE_SET, "Organization", "Corporation", "OnlineBusiness"])
const PROVIDERS: [RegExp, string][] = [
  [/yoast-schema-graph/, "Yoast SEO"],
  [/rank-math-schema/, "Rank Math"],
  [/aioseo-schema/, "All in One SEO"],
  [/seopress/i, "SEOPress"],
  [/autodescription|the-seo-framework/i, "The SEO Framework"],
]

/**
 * Business schema already in a page's HTML (not ours): LocalBusiness types, or an organization
 * with an address. `provider` guesses which plugin prints it.
 */
export function findBusinessSchema(html: string): { types: string[]; provider: string | null } {
  const types = new Set<string>()
  let provider: string | null = null
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
  for (const m of html.matchAll(re)) {
    const attrs = m[1]
    if (!/type\s*=\s*["']?application\/ld\+json/i.test(attrs) || /lmc-schema/.test(attrs)) continue
    let data: unknown
    try {
      data = JSON.parse(m[2])
    } catch {
      continue
    }
    const before = types.size
    const walk = (v: unknown, depth: number) => {
      if (depth > 6 || !v || typeof v !== "object") return
      if (Array.isArray(v)) {
        for (const x of v.slice(0, 50)) walk(x, depth + 1)
        return
      }
      const o = v as Record<string, unknown>
      const t = Array.isArray(o["@type"]) ? o["@type"] : [o["@type"]]
      for (const x of t) {
        if (typeof x !== "string" || !BUSINESSY.has(x)) continue
        if (TYPE_SET.has(x) || (o.address && typeof o.address === "object")) types.add(x)
      }
      if (o["@graph"]) walk(o["@graph"], depth + 1)
    }
    walk(data, 0)
    if (types.size > before && !provider) {
      provider = PROVIDERS.find(([p]) => p.test(attrs))?.[1] ?? null
    }
  }
  return { types: [...types], provider }
}
