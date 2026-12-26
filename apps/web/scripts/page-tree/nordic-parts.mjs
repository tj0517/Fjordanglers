/**
 * FA-7.25 — the building blocks of the hidden Nordic pages: norway.mjs, sweden.mjs and finland.mjs.
 *
 * Every fact comes from a page visitors can open today; `sources` names it. Nothing is taken from hidden
 * copies, other database fields or general knowledge; what the public pages leave open is left out here
 * and listed in the task's report.
 */
import { SHARED } from './plan.mjs'

export const photo = (path, alt, focus = '50% 50%') => ({ path, alt, focus })
export const card = c => ({ tags: [], text: null, photo: null, species: null, price_from_cents: null, currency: 'EUR', price_unit: null, guide_id: null, offer_id: null, link_href: '#zapytanie', cta_label: 'Check dates', photos: [], details: [], ask_label: null, ...c })

const ref = (type, background, id, items = []) => ({ type, background, shared_section_id: id, items })
/** The page's guides. `name` = the first name used on the public pages, where the profile holds a company. */
export const people = (...guides) => ref('guide_portraits', 'grain', SHARED.guides, guides)
export const suggestion = ref('suggestion', 'grain', SHARED.suggestion)
export const booking = ref('step_cards', 'cream', SHARED.booking)
export const notSure = ref('cta_band', 'salmon_band', SHARED.notSure)
export const faq = questions => ref('faq', 'grain', SHARED.faq, questions.map(([question, answer]) => ({ question, answer })))

export const choose = (heading, items) => ({ type: 'trip_cards', background: 'cream', eyebrow: 'Choose your trip', heading, items })
export const more = (country, items) => ({ type: 'trip_cards', background: 'cream', eyebrow: `More ways to fish in ${country}`, heading: 'Not sure yet? Compare the other trips.', items })
export const trip = (...paragraphs) => ({ type: 'rich_text', background: 'cream', eyebrow: 'The trip', heading: 'About this trip', body: paragraphs.join('\n\n') })
export const when = month => ({ type: 'where_when', background: 'cream', eyebrow: 'When to come', heading: 'When are you coming?', subtitle: 'Pick a month and see what is fishing well.', items: [{ info: [], initial_month: month }] })
export const priceBox = { type: 'offer_summary', background: 'cream', items: [{ facts: [], price_from_cents: null, currency: 'EUR', price_unit: null, cta_note: null, footnote: null }] }
export const form = options => ({ type: 'inquiry_form', background: 'grain', eyebrow: 'Next step', heading: 'Send your inquiry', subtitle: 'Two minutes, free, no obligation. We reply within 24 h.', items: options.map(label => ({ label, offer_id: null })) })

export const month = (m, note) => ({ month: m, note, link_href: null, link_label: null })
/** `path` = `<hub>/_calendar/<file>`; a species without a photo is not drawn, so it is not listed. */
export const species = (name, path, best, good) => ({ name, photo: photo(path, name), best_months: best, good_months: good, notes: [] })

const page = (hub_slug, slug, p) => ({ hub_slug, slug, show_on_trips_map: false, ...p })
export const hubPage = (hub, p) => page(hub, 'trips', { hero_style: 'full_bleed', back_href: null, ...p })
/** A trip's button: "Plan your trip" on several days, "Check availability" on the others (tj, 2026-12-26). */
export const tripPage = (hub, slug, { multi = false, ...p }) =>
  page(hub, slug, { hero_style: 'gallery', back_href: `/${hub}/trips`, cta_label: multi ? 'Plan your trip' : 'Check availability', cta_href: '#zapytanie', ...p })
