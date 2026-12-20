import type { Country } from '@fa/db/shared/countries'

/** South-west and north-east corner, [latitude, longitude], as Leaflet takes them. */
export type Bounds = [[number, number], [number, number]]

const WORLD: Bounds = [[-60, -170], [75, 180]]

/** Where the map of a guide without areas opens. Mainland only, so that far islands do not shrink it. */
const COUNTRY_BOUNDS: Record<Country, Bounds> = {
  Norway:        [[57.9, 4.5], [71.2, 31.2]],
  Sweden:        [[55.3, 11.0], [69.1, 24.2]],
  Finland:       [[59.7, 20.5], [70.1, 31.6]],
  Iceland:       [[63.3, -24.6], [66.6, -13.4]],
  Denmark:       [[54.5, 8.0], [57.8, 12.7]],
  Argentina:     [[-55.1, -73.6], [-21.8, -53.6]],
  Chile:         [[-55.9, -75.7], [-17.5, -66.4]],
  'New Zealand': [[-47.4, 166.3], [-34.3, 178.6]],
}

const isCountry = (name: string): name is Country => Object.hasOwn(COUNTRY_BOUNDS, name)

export const boundsOf = (country: string | null): Bounds =>
  country != null && isCountry(country) ? COUNTRY_BOUNDS[country] : WORLD
