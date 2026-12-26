/**
 * When a country is ready for ads (FA-A.41), in one place. Pure: the rows come from ./read.ts, and the
 * answer is computed on every open and stored nowhere, so it cannot go stale.
 *
 * Ready (tj, 2026-12-25 and 2026-12-26, docs/tasks/FA-A.41.md): at least 3 active guides, at least 3 of
 * them with a confirmed price list, the country page switched on and at least one trip page switched on.
 * - An active guide counts also while hidden on the website.
 * - A price list counts when it is confirmed and not past its end date; a coming season counts.
 * - The country page is where the country's address leads: `/iceland` leads to /iceland/trips, so that
 *   page is Iceland's country page and never one of its trip pages.
 * - An offer in its old look, while its new page is off, is not a trip page.
 */
import { COUNTRIES } from '@fa/db/shared/countries'
import { DESTINATION_HUBS, getHubCountries } from '@fa/db/shared/destinations'
import { pathMoveTarget } from '@fa/db/shared/redirects/page-moves'
import { AD_COUNTRIES, adCountryOf, type AdCountry } from '../money/rules'

/** Guides, and guides with a price list, that a country needs. */
export const NEEDED = 3

export interface ReadinessGuide { id: string; name: string; country: string; active: boolean }

export interface ReadinessPage {
  id:      string
  title:   string
  /** 'page' | 'hub' | 'experience' (`landing_pages.kind`). */
  kind:    string
  hubSlug: string
  slug:    string | null
  visible: boolean
  /** Of an offer's own page: the offer is active. Without that its address shows nothing. Null for other pages. */
  offerActive: boolean | null
}

export interface ReadinessRows {
  guides: ReadinessGuide[]
  prices: { guideId: string; state: string; validTo: string | null }[]
  pages:  ReadinessPage[]
}

/** What to open to close a gap. */
export interface GapLink { id: string; name: string }

export type Gap =
  /** Nobody to point at: the guides are not there yet. */
  | { kind: 'guides'; missing: number }
  /** `guides`: every active guide without a price list. */
  | { kind: 'price_lists'; missing: number; guides: GapLink[] }
  /** `pages`: the ones that are there and switched off; empty: there is none yet. */
  | { kind: 'country_page' | 'trip_page'; pages: GapLink[] }

export interface CountryReadiness {
  country:     AdCountry
  guides:      number
  priceLists:  number
  countryPage: boolean
  tripPage:    boolean
  ready:       boolean
  /** What stops the country from being ready. */
  blocking:    Gap[]
  /** What is missing and does not stop it: an active guide without a price list beyond the ones needed. */
  other:       Gap[]
}

const HUBS = new Map(DESTINATION_HUBS.map(hub => [adCountryOf(getHubCountries(hub)[0]), hub.slug]))

const countsAsPriceList = (entry: ReadinessRows['prices'][number], today: string) =>
  entry.state === 'confirmed' && (entry.validTo == null || entry.validTo >= today)

const isOn = (page: ReadinessPage) => page.visible && page.offerActive !== false
const pageLink = ({ id, title }: ReadinessPage): GapLink => ({ id, name: title })

/** `today`: 'YYYY-MM-DD', Europe/Warsaw. Every country, in the order of Ads. */
export function computeReadiness(rows: ReadinessRows, today: string): CountryReadiness[] {
  const priced = new Set(rows.prices.filter(p => countsAsPriceList(p, today)).map(p => p.guideId))

  return AD_COUNTRIES.map((country): CountryReadiness => {
    const guides = rows.guides.filter(g => g.active && adCountryOf(g.country) === country)
    const without = guides.filter(g => !priced.has(g.id)).map(({ id, name }) => ({ id, name }))
    const priceLists = guides.length - without.length

    const hub = HUBS.get(country)
    const movedTo = hub == null ? null : pathMoveTarget(`/${hub}`)
    const isMoveTarget = (p: ReadinessPage) => movedTo != null && p.kind === 'page' && p.hubSlug === movedTo.hubSlug && p.slug === movedTo.slug
    const pages = rows.pages.filter(p => p.hubSlug === hub)
    const countryPages = pages.filter(p => p.kind === 'hub' || isMoveTarget(p))
    const tripPages = pages.filter(p => !countryPages.includes(p))

    const countryPage = countryPages.some(isOn)
    const tripPage = tripPages.some(isOn)
    const priceGap = (missing: number): Gap => ({ kind: 'price_lists', missing, guides: without })

    const blocking: Gap[] = []
    if (guides.length < NEEDED) blocking.push({ kind: 'guides', missing: NEEDED - guides.length })
    if (priceLists < NEEDED) blocking.push(priceGap(NEEDED - priceLists))
    if (!countryPage) blocking.push({ kind: 'country_page', pages: countryPages.map(pageLink) })
    if (!tripPage) blocking.push({ kind: 'trip_page', pages: tripPages.map(pageLink) })

    return {
      country, guides: guides.length, priceLists, countryPage, tripPage,
      ready: blocking.length === 0,
      blocking,
      other: priceLists >= NEEDED && without.length > 0 ? [priceGap(without.length)] : [],
    }
  })
}

// ─── Asked for, not offered ───────────────────────────────────────────────────

export interface AskedCountry { country: string; inquiries: number }

/**
 * The countries clients asked about where we have no active guide, most asked first; Chile and Argentina
 * are Patagonia. An inquiry without a country says nothing. "Other" is what the form knows, shown as it is.
 */
export function askedElsewhere(asked: (string | null)[], guides: ReadinessGuide[]): AskedCountry[] {
  const nameOf = (country: string) => {
    const text = country.trim()
    const known = COUNTRIES.find(c => c.toLowerCase() === text.toLowerCase()) ?? text
    return adCountryOf(known) ?? known
  }
  const covered = new Set(guides.filter(g => g.active).map(g => nameOf(g.country).toLowerCase()))
  const found = new Map<string, AskedCountry>()
  for (const country of asked) {
    const name = nameOf(country ?? '')
    const key = name.toLowerCase()
    if (name === '' || covered.has(key)) continue
    const known = found.get(key)
    if (known == null) found.set(key, { country: name, inquiries: 1 })
    else known.inquiries++
  }
  return [...found.values()].sort((a, b) => b.inquiries - a.inquiries || a.country.localeCompare(b.country))
}
