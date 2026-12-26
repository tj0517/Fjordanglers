/**
 * What the Locations screens, the guide card and "Ask guide" read (FA-A.17). SERVER-ONLY and guarded by
 * the caller, like ./write. A hidden location is read by nobody but the AI's naming rule (`knownNames`).
 */
import { ANY_GUIDE, readGuideConversation, readMessageSources, type ConversationView, type MessageSource } from '../archive/guide-messages'
import { namesOf } from '../auth/names'
import { factError, fieldStates, type FieldState, type StoredFieldValue } from '../guides/facts-shared'
import { listGuideNames } from '../guides/names'
import { COUNTED, PAGE, readAll } from '../read-all'
import { createServiceClient } from '../server'
import { LOCATION_FIELD_KEYS, type LocationFieldKey } from '../shared/locations/fields'
import type { LocationName } from '../shared/locations/naming'
import { clientPriceLines, type PriceLine } from '../shared/locations/price-lines'
import { lastLocationRun, type LastLocationRun } from './fact-runs'

export interface LocationRow { id: string; name: string; countryId: string | null }

/** Every visible location, countries and places, by name. */
export async function readLocations(): Promise<LocationRow[]> {
  const db = createServiceClient()
  const rows = await readAll(after => db.from('locations').select('id, name, parent_id', COUNTED)
    .is('hidden_at', null).gt('id', after).order('id').limit(PAGE), factError)
  return rows.map(r => ({ id: r.id, name: r.name, countryId: r.parent_id })).sort((a, b) => a.name.localeCompare(b.name))
}

export interface GuideAtLocation { locationId: string; guideId: string; /** 1 = the first choice. */ rank: number }

/** Who guides at these locations, in order. */
export async function readGuidesAt(locationIds: string[]): Promise<GuideAtLocation[]> {
  if (locationIds.length === 0) return []
  const { data, error } = await createServiceClient().from('location_guides')
    .select('location_id, guide_id, rank').in('location_id', locationIds).order('rank').limit(PAGE)
  if (error != null) throw factError(error)
  return data.map(r => ({ locationId: r.location_id, guideId: r.guide_id, rank: r.rank }))
}

export interface LocationListItem {
  id:        string
  name:      string
  /** Own confirmed fields; what a place takes from its country does not count. */
  confirmed: number
  waiting:   number
  /** Name of the first-choice guide; null = none set. */
  first:     string | null
}

export interface CountryListItem extends LocationListItem { places: LocationListItem[] }

export async function listLocations(): Promise<CountryListItem[]> {
  const db = createServiceClient()
  const rows = await readLocations()
  const [values, guides, names] = await Promise.all([
    readAll(after => db.from('location_field_values').select('id, location_id, state', COUNTED)
      .in('state', ['proposed', 'confirmed']).in('field_key', LOCATION_FIELD_KEYS).gt('id', after).order('id').limit(PAGE), factError),
    readGuidesAt(rows.map(r => r.id)),
    listGuideNames(),
  ])
  const nameOf = new Map(names.map(g => [g.id, g.name]))
  const item = ({ id, name }: LocationRow): LocationListItem => {
    const own = values.filter(v => v.location_id === id)
    const first = guides.find(g => g.locationId === id && g.rank === 1)
    return {
      id, name,
      confirmed: own.filter(v => v.state === 'confirmed').length,
      waiting:   own.filter(v => v.state === 'proposed').length,
      first:     first == null ? null : nameOf.get(first.guideId) ?? null,
    }
  }
  return rows.filter(r => r.countryId == null)
    .map(country => ({ ...item(country), places: rows.filter(r => r.countryId === country.id).map(item) }))
}

/** Confirmed client prices of the guides given, one line per thing priced. */
async function readClientPrices(guideIds: string[]): Promise<PriceLine[]> {
  if (guideIds.length === 0) return []
  const db = createServiceClient()
  const rows = await readAll(after => db.from('guide_price_entries')
    .select('id, name, currency, days, state, valid_to, area:guide_areas(name), guide_price_entry_prices(anglers, price_cents)', COUNTED)
    .in('guide_id', guideIds).eq('state', 'confirmed').gt('id', after).order('id').limit(PAGE), factError)
  return clientPriceLines(rows.map(r => ({
    name: r.name, area: r.area?.name ?? null, currency: r.currency, days: r.days, state: r.state, validTo: r.valid_to,
    prices: r.guide_price_entry_prices.map(p => ({ anglers: p.anglers, priceCents: p.price_cents })),
  })), new Date().toISOString().slice(0, 10))
}

export interface LocationCard {
  id:      string
  name:    string
  country: { id: string; name: string } | null
  /** A country's visible places; they are hidden together with it. */
  places:  { id: string; name: string }[]
  fields:  Record<LocationFieldKey, FieldState>
  /** For a place's field without a confirmed value of its own: the country's confirmed one. Never a proposed one. */
  inherited: Partial<Record<LocationFieldKey, StoredFieldValue>>
  /** In order; the first choice has rank 1. */
  guides:  { id: string; name: string; rank: number }[]
  /** From the price lists of the location's guides; for a country also of its places' guides. */
  prices:  PriceLine[]
  /** Names of the people who decided about something here, by id. */
  people:  Record<string, string>
  /** Channel and date of each quoted message that is still in a guide's conversation, by message id. */
  sources: Record<string, MessageSource>
  lastRun: LastLocationRun | null
}

async function readFields(locationId: string): Promise<Record<LocationFieldKey, FieldState>> {
  const db = createServiceClient()
  const rows = await readAll(after => db.from('location_field_values').select('*', COUNTED)
    .eq('location_id', locationId).gt('id', after).order('id').limit(PAGE), factError)
  return fieldStates(LOCATION_FIELD_KEYS, rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)))
}

/** Null when there is no such location, or it is hidden. */
export async function readLocationCard(locationId: string): Promise<LocationCard | null> {
  const rows = await readLocations()
  const location = rows.find(r => r.id === locationId)
  if (location == null) return null
  const country = rows.find(r => r.id === location.countryId) ?? null
  const places = rows.filter(r => r.countryId === locationId)

  const [fields, countryFields, guidesHere, names, lastRun] = await Promise.all([
    readFields(locationId),
    country == null ? null : readFields(country.id),
    readGuidesAt([locationId, ...places.map(p => p.id)]),
    listGuideNames(),
    lastLocationRun(locationId),
  ])
  const inherited = Object.fromEntries(LOCATION_FIELD_KEYS.flatMap((key) => {
    const value = fields[key].confirmed == null ? countryFields?.[key].confirmed : null
    return value == null ? [] : [[key, value]]
  }))

  const all = Object.values(fields)
  const deciders = all.map(f => f.confirmed?.decidedBy).filter(id => id != null)
  const quoted = all.flatMap(f => [f.confirmed, ...f.proposed]).map(v => v?.sourceRef).filter(ref => ref != null)
  const [people, sources, prices] = await Promise.all([
    namesOf([...new Set(deciders)], factError),
    readMessageSources(ANY_GUIDE, quoted),
    readClientPrices([...new Set(guidesHere.map(g => g.guideId))]),
  ])
  const nameOf = new Map(names.map(g => [g.id, g.name]))
  const brief = ({ id, name }: LocationRow) => ({ id, name })
  return {
    id: location.id, name: location.name, country: country == null ? null : brief(country), places: places.map(brief),
    fields, inherited, prices, people, sources, lastRun,
    guides: guidesHere.filter(g => g.locationId === locationId).map(g => ({ id: g.guideId, name: nameOf.get(g.guideId) ?? '', rank: g.rank })),
  }
}

export interface GuideLocation { id: string; name: string; country: string | null; rank: number }

/** Where a guide is the first choice or a backup, first choices first. Hidden locations are left out. */
export async function readLocationsOfGuide(guideId: string): Promise<GuideLocation[]> {
  const { data, error } = await createServiceClient().from('location_guides')
    .select('rank, location:locations!inner(id, name, parent_id, hidden_at)')
    .eq('guide_id', guideId).is('location.hidden_at', null)
  if (error != null) throw factError(error)
  if (data.length === 0) return []
  const names = new Map((await readLocations()).map(l => [l.id, l.name]))
  return data
    .map(({ rank, location }) => ({ id: location.id, name: location.name, country: names.get(location.parent_id ?? '') ?? null, rank }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
}

/** The visible location and every name FA knows, hidden locations too: what the AI's naming rule needs. Null = not there, or hidden. */
export async function readLocationNames(locationId: string): Promise<{ location: LocationName; known: LocationName[] } | null> {
  const db = createServiceClient()
  const rows = await readAll(after => db.from('locations').select('id, name, parent_id, hidden_at', COUNTED).gt('id', after).order('id').limit(PAGE), factError)
  const nameOf = new Map(rows.map(r => [r.id, r.name]))
  const named = (r: (typeof rows)[number]): LocationName => ({ name: r.name, country: nameOf.get(r.parent_id ?? '') ?? null })
  const own = rows.find(r => r.id === locationId && r.hidden_at == null)
  return own == null ? null : { location: named(own), known: rows.map(named) }
}

/** The whole conversation behind a message quoted on this location's card; null for any other message. */
export async function readLocationSource(locationId: string, messageId: string): Promise<ConversationView | null> {
  const { count, error } = await createServiceClient().from('location_field_values')
    .select('id', { count: 'exact', head: true }).eq('location_id', locationId).eq('source_ref', messageId)
  if (error != null) throw factError(error)
  return (count ?? 0) === 0 ? null : readGuideConversation(ANY_GUIDE, messageId)
}
