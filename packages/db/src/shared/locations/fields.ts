/**
 * The fields FA keeps about a location (FA-A.17; tj, 2026-12-23) — pure, no I/O. A country and a place
 * have the same ones. Types and value checks are the guides' (../facts/field). Who guides there and
 * the price are not fields: the guides are an ordered list, the price comes from their price lists.
 *
 * The key is what the database stores (`location_field_values.field_key`): never rename one without a
 * migration of the rows.
 */
import { checkFactValue, type FactCheck, type FactField } from '../facts/field'

export type LocationFieldGroup = 'where' | 'when' | 'what' | 'licence' | 'notes'

type LocationField = { group: LocationFieldGroup } & FactField

const fact = { kind: 'hard', type: 'text' } as const
const described = { kind: 'descriptive', type: 'text' } as const
const yearly = { kind: 'hard', type: 'date', precision: 'month-day' } as const

export const LOCATION_FIELDS = {
  waters:        { group: 'where', ...described },
  getting_there: { group: 'where', ...described },

  season_opens:   { group: 'when', ...yearly },
  season_closes:  { group: 'when', ...yearly },
  best_months:    { group: 'when', ...fact },
  closed_periods: { group: 'when', ...fact },

  species_by_season: { group: 'what', ...described },
  techniques:        { group: 'what', ...described },
  wading_or_boat:    { group: 'what', ...described },
  difficulty:        { group: 'what', ...described },

  licence_buyer: { group: 'licence', ...fact },
  licence_place: { group: 'licence', ...fact },
  licence_price: { group: 'licence', ...fact },

  good_for:         { group: 'notes', ...described },
  bad_weather_plan: { group: 'notes', ...described },
  pitfalls:         { group: 'notes', ...described },
} as const satisfies Record<string, LocationField>

export type LocationFieldKey = keyof typeof LOCATION_FIELDS

export const LOCATION_FIELD_KEYS = Object.keys(LOCATION_FIELDS) as LocationFieldKey[]

export function isLocationFieldKey(key: string): key is LocationFieldKey {
  return Object.hasOwn(LOCATION_FIELDS, key)
}

export function checkLocationValue(key: LocationFieldKey, value: unknown): FactCheck {
  return checkFactValue(key, LOCATION_FIELDS[key], value)
}
