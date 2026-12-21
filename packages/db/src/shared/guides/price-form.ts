/**
 * A price-list entry as a person types it (FA-A.11) — pure, no I/O, no floats. The form shows the
 * preview from it and the server saves from it, so both read the same text the same way.
 */
import type { PriceEntryContent } from '../../guides/price-list'

export interface PriceForm {
  name:      string
  /** Id of one of the guide's areas, or empty = all areas. */
  areaId:    string
  currency:  string
  /** How many days the price covers (FA-A.26); empty = 1, a day price. */
  days?:     string
  /** YYYY-MM-DD, or empty = no limit. */
  validFrom: string
  validTo:   string
  prices:    { anglers: string; price: string }[]
}

/**
 * "1100", "1 100", "1 100.50", "1100,5" → integer minor units; null for anything else. A comma or a
 * dot followed by three digits is refused, not guessed: "1,100" is 1100 to some and 1.1 to others.
 */
export function parsePrice(text: string): number | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(text.trim().replace(/(?<=\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g, ''))
  if (match == null) return null
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return cents > 0 ? cents : null
}

/** Minor units → the text `parsePrice` reads back: "1100", "1100.50". */
export function priceToText(cents: number): string {
  const rest = cents % 100
  const whole = String((cents - rest) / 100)
  return rest === 0 ? whole : `${whole}.${String(rest).padStart(2, '0')}`
}

/** Empty → 1 (a day price); otherwise a whole number of days from 1 to 60. */
function parseDays(text: string | undefined): number | null {
  const value = (text ?? '').trim()
  if (value === '') return 1
  const days = /^\d{1,2}$/.test(value) ? Number(value) : 0
  return days >= 1 && days <= 60 ? days : null
}

function parseAnglers(text: string): number | null {
  const anglers = /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : 0
  return anglers >= 1 ? anglers : null
}

export type PriceFormCheck =
  | { ok: true; entry: PriceEntryContent }
  | { ok: false; message: string }

export function readPriceForm(form: PriceForm): PriceFormCheck {
  const refuse = (message: string): PriceFormCheck => ({ ok: false, message })

  const name = form.name.trim()
  if (name === '') return refuse('Enter a name, for example "Full day".')
  const currency = form.currency.trim().toUpperCase()
  if (!Intl.supportedValuesOf('currency').includes(currency)) return refuse('Enter a three-letter currency code, for example NZD.')
  const days = parseDays(form.days)
  if (days == null) return refuse('Days: enter how many days the price covers, from 1 to 60.')
  const validFrom = form.validFrom === '' ? null : form.validFrom
  const validTo = form.validTo === '' ? null : form.validTo
  if (validFrom != null && validTo != null && validTo < validFrom) return refuse('The entry ends before it starts.')

  const prices: PriceEntryContent['prices'] = []
  for (const row of form.prices) {
    if (row.anglers.trim() === '' && row.price.trim() === '') continue
    const anglers = parseAnglers(row.anglers)
    if (anglers == null) return refuse('Number of anglers: enter a whole number from 1 to 99.')
    const priceCents = parsePrice(row.price)
    if (priceCents == null) return refuse(`Price for ${anglers}: enter an amount like 1100 or 1100.50.`)
    if (prices.some(p => p.anglers === anglers)) return refuse(`There are two prices for ${anglers}.`)
    prices.push({ anglers, priceCents })
  }
  if (prices.length === 0) return refuse('Enter a price for at least one number of anglers.')
  return { ok: true, entry: { name, areaId: form.areaId === '' ? null : form.areaId, currency, days, validFrom, validTo, prices } }
}

/**
 * Do two entries price the same thing on the same day? The rule of the database constraint
 * `guide_price_entries_no_clash`, which decides; this only picks the entries to show.
 */
export function entriesClash(a: PriceEntryContent, b: PriceEntryContent): boolean {
  const name = (e: PriceEntryContent) => e.name.trim().toLowerCase()
  const startsByEndOf = (x: PriceEntryContent, y: PriceEntryContent) =>
    x.validFrom == null || y.validTo == null || x.validFrom <= y.validTo
  return name(a) === name(b) && a.areaId === b.areaId && startsByEndOf(a, b) && startsByEndOf(b, a)
}
