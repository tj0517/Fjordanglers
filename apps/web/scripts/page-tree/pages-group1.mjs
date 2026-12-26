/**
 * FA-7.25 — what the pattern alone cannot know about a public page: its calendar, its price, the cards
 * of its other trips. Only facts already public on the site; the price is the one on the page's own card.
 */
import { pagePath } from './plan.mjs'

/** The season around Bariloche (Nov – May). Both pages showed the season of Puerto Natales (tj, 2026-12-26). */
const BARILOCHE = 'b0a0204b-a9f1-4003-b127-7c7e3f592ca3'

const firstItem = change => s => ({ items: s.items.map((item, i) => (i === 0 ? { ...item, ...change(item) } : item)) })

/** "No payment until your guide confirms …": the booking section and the box's own points say it (tj, 2026-12-26). */
const noPaymentNote = firstItem(box => ({ footnote: (box.footnote ?? '').replace(/\s*No payment until your guide confirms[^.]*\./, '').trim() || null }))

/** The page asks for the dates in its short form: a card's "Check dates" opens it. */
const cardsToForm = s => ({ items: s.items.map(card => (card.link_href === '#ask' ? { ...card, link_href: '#zapytanie' } : card)) })

/** Path → { page, change } for planPage(). A page not listed here follows the pattern as it is. */
export const EXTRA = {
  '/iceland/day-trips': { change: { price: noPaymentNote } },
  '/iceland/salmon-day': { change: { price: noPaymentNote } },
  '/experiences/half-and-full-day-trips': {
    change: { price: firstItem(() => ({ price_from_cents: 84000, currency: 'NZD', price_unit: '/ 2 anglers' })) },
  },
  '/experiences/adventure-days': { change: { choose: cardsToForm } },
  '/patagonia/bariloche-day-trips': { page: { season_calendar_id: BARILOCHE } },
  '/patagonia/bariloche-multi-day-trips': { page: { season_calendar_id: BARILOCHE } },
}

const NORTH_ISLAND = ['/experiences/north-island', 'on the North Island']
const PUERTO_NATALES = ['/experiences/patagonia-puerto-natales', 'around Puerto Natales']
const PUNTA_ARENAS = ['/experiences/punta-arenas', 'around Punta Arenas']
/** Trip pages with no "More ways to fish": they get their region's own cards, less the page itself. */
const MORE_FROM = {
  '/experiences/half-and-full-day-trips': NORTH_ISLAND,
  '/experiences/multi-day-trips': NORTH_ISLAND,
  '/experiences/adventure-days': NORTH_ISLAND,
  '/experiences/saltwater-fly-fishing': NORTH_ISLAND,
  '/patagonia/chinook': PUERTO_NATALES,
  '/patagonia/sea-run-brown-trout': PUERTO_NATALES,
  '/patagonia/brown-brook-trout-fly-fishing-patagonia-chile': PUERTO_NATALES,
  '/patagonia/lake-fly-fishing-boat-puerto-natales': PUERTO_NATALES,
  '/patagonia/punta-arenas-day-trip': PUNTA_ARENAS,
  '/patagonia/punta-arenas-multi-day': PUNTA_ARENAS,
}

export function extraFor(path, { pages, sections }) {
  const extra = EXTRA[path] ?? {}
  const from = MORE_FROM[path]
  if (from == null) return extra
  const [region, where] = from
  const regionId = pages.find(p => pagePath(p) === region)?.id
  const cards = sections.filter(s => s.page_id === regionId && s.type === 'trip_cards' && s.visible).sort((a, b) => a.position - b.position)[0]
  if (cards == null) throw new Error(`no trip cards on ${region}`)
  return {
    ...extra,
    add: {
      ...extra.add,
      more: {
        type: 'trip_cards', background: 'cream', eyebrow: `More ways to fish ${where}`, heading: 'Not sure yet? Compare the other trips.',
        items: cards.items.filter(card => !(card.link_href ?? '').endsWith(path)),
      },
    },
  }
}
