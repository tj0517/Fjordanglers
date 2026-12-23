import type { LastLocationRun } from '@fa/db/locations/fact-runs'
import { formatCents } from '@fa/db/shared/format-price'
import type { LocationFieldGroup, LocationFieldKey } from '@fa/db/shared/locations/fields'
import type { PriceLine } from '@fa/db/shared/locations/price-lines'
import { shortDayText } from './guide-text'

/** How the Locations screens name things (FA-A.17). Pure: used on the server and in the browser. */

export const LOCATION_GROUP_LABELS: Record<LocationFieldGroup, string> = {
  where: 'Where', when: 'When', what: 'What', licence: 'Licence', notes: 'Notes',
}

export const LOCATION_FIELD_LABELS: Record<LocationFieldKey, string> = {
  waters: 'Waters', getting_there: 'Getting there',
  season_opens: 'Season opens', season_closes: 'Season closes', best_months: 'Best months', closed_periods: 'Closed periods',
  species_by_season: 'Species by season', techniques: 'Techniques', wading_or_boat: 'Wading or boat', difficulty: 'Difficulty',
  licence_buyer: 'Who buys it', licence_place: 'Where', licence_price: 'Price',
  good_for: 'Good for', bad_weather_plan: 'Bad weather plan', pitfalls: 'Pitfalls',
}

/** When the AI last read conversations for this location, and whether it left some out. */
export function lastRunText(run: LastLocationRun | null): string {
  if (run == null) return 'Never run'
  const day = `Last run ${shortDayText(run.finishedAt ?? run.startedAt)}`
  return run.olderNotRead ? `${day} · older messages were not read` : day
}

/** 1 = the first choice, everything after it a backup. */
export const rankText = (rank: number) => (rank === 1 ? 'first choice' : 'backup')

/** "Full day (Lake Taupō) · 2 anglers"; a longer trip also says how many days. */
export function priceLabel({ name, area, days, anglers }: PriceLine): string {
  return [
    area == null ? name : `${name} (${area})`,
    days > 1 ? `${days} days` : null,
    `${anglers} ${anglers === 1 ? 'angler' : 'anglers'}`,
  ].filter(Boolean).join(' · ')
}

/** "NZ$1,320", or "NZ$1,320 – NZ$1,560" across guides. */
export function priceText({ currency, fromCents, toCents }: PriceLine): string {
  const from = formatCents(fromCents, currency)
  return fromCents === toCents ? from : `${from} – ${formatCents(toCents, currency)}`
}
