/**
 * FA-7.25 — the page tree's one pattern: from today's sections of a page to the sections it should have.
 *
 * Pure: takes the pages and sections read from the database, returns what each page's rows become.
 * `sql.mjs` turns the result into the data migration. Nothing here writes or reads anything.
 *
 * Roles, not types: `salmon_weeks` is a "When to come", `plan_form` a "Next step", the last `trip_cards`
 * of a trip page "More ways to fish". A section with no role stays, right after the section it follows today.
 */
export const SHARED = {
  suggestion: '66ca8947-2d2d-46d2-90a5-d88dd2c4459e',
  booking: '72c0eef1-0559-4d95-ba28-705f4b4507a3',
  guides: 'b16e1ca8-af1f-4c58-80b4-8145663397d9',
  faq: '9ee01f3a-f9b3-4958-84e8-f468b7666b0c',
  whyGuide: '2a802178-d1f2-468b-9320-13d107693f26',
  stay: '451b6d6f-d88c-42c2-9869-2162572bd8ef',
  notSure: '921d3dfd-23e1-4bf3-8f75-2d4c797d6033',
}

export const ORDER = {
  A: ['choose', 'suggestion', 'when', 'guides', 'booking', 'faq', 'not_sure', 'read'],
  B: ['choose', 'suggestion', 'when', 'guides', 'booking', 'faq', 'not_sure', 'read'],
  C: ['price', 'trip', 'choose', 'when', 'stay', 'guides', 'booking', 'faq', 'next', 'more'],
}

const TRIP = (path, extra = {}) => ({ path, kind: 'C', ...extra })
/** Every page of Group 1. `multi`: the accommodation section; `why`: "One guide, start to finish" stays. */
export const PAGES = [
  { path: '/iceland/trips', kind: 'A' },
  { path: '/new-zealand', kind: 'A' },
  { path: '/patagonia', kind: 'A' },
  { path: '/experiences/patagonia-puerto-natales', kind: 'B' },
  { path: '/experiences/punta-arenas', kind: 'B' },
  { path: '/experiences/tierra-del-fuego', kind: 'B' },
  { path: '/experiences/bariloche', kind: 'B' },
  { path: '/experiences/north-island', kind: 'B' },
  { path: '/experiences/south-island', kind: 'B' },
  TRIP('/iceland/day-trips'),
  TRIP('/iceland/multi-day', { multi: true }),
  TRIP('/iceland/salmon-day'),
  TRIP('/experiences/half-and-full-day-trips'),
  TRIP('/experiences/multi-day-trips', { multi: true }),
  TRIP('/experiences/adventure-days'),
  TRIP('/experiences/saltwater-fly-fishing'),
  TRIP('/patagonia/day-trips'),
  TRIP('/patagonia/multi-day', { multi: true }),
  TRIP('/patagonia/chinook'),
  TRIP('/patagonia/sea-run-brown-trout'),
  TRIP('/patagonia/brown-brook-trout-fly-fishing-patagonia-chile'),
  TRIP('/patagonia/lake-fly-fishing-boat-puerto-natales'),
  TRIP('/patagonia/punta-arenas-day-trip'),
  TRIP('/patagonia/punta-arenas-multi-day', { multi: true }),
  TRIP('/patagonia/bariloche-day-trips'),
  TRIP('/patagonia/bariloche-multi-day-trips', { multi: true }),
]

const WHEN = new Set(['where_when', 'hub_season', 'salmon_weeks'])
const RESPONSIBLE = /who is responsible/i

export const pagePath = p =>
  p.kind === 'experience' ? `/experiences/${p.exp_slug}` : `/${p.hub_slug}${p.slug ? `/${p.slug}` : ''}`

const emptyContent = { eyebrow: null, heading: null, subtitle: null, body: null, photos: [], items: [], form_texts: {} }
const words = s => `${s.eyebrow ?? ''} ${s.heading ?? ''}`

/** "Your guides" with nobody chosen draws nothing. */
const isEmptyGuides = s => s.type === 'guide_portraits' && s.items.length === 0 && s.shared_section_id == null

/** The role each section plays on its page; undefined = none, it is kept beside the section before it. */
function rolesOf(kind, sections) {
  const roles = new Map()
  const take = (role, s) => { if (s != null && ![...roles.values()].includes(role)) roles.set(s.id, role) }
  const byType = type => sections.filter(s => s.type === type)
  const visibleFirst = list => list.find(s => s.visible) ?? list[0]

  take('suggestion', visibleFirst(byType('suggestion')))
  take('guides', visibleFirst(byType('guide_portraits').filter(s => !isEmptyGuides(s))))
  take('booking', visibleFirst(byType('step_cards')))
  take('faq', visibleFirst(byType('faq')))
  // Two seasons on one page: the month picker is the one that stays (tj, 2026-12-26).
  take('when', visibleFirst(byType('where_when')) ?? visibleFirst(sections.filter(s => WHEN.has(s.type))))
  const cards = byType('trip_cards')
  if (kind === 'C') {
    const more = [...cards].reverse().find(s => /more ways|other trips/i.test(words(s)))
    take('price', byType('offer_summary')[0])
    take('trip', byType('rich_text').find(s => s.visible))
    take('more', more)
    take('choose', cards.find(s => s !== more && s.visible))
    take('stay', byType('photo_split')[0])
    take('next', visibleFirst([...byType('plan_form'), ...byType('inquiry_form')]))
  } else {
    take('choose', cards.find(s => s.visible))
    take('not_sure', byType('cta_band')[0])
    take('read', byType('blog_cards')[0])
  }
  return roles
}

/** A row that draws a shared section: its texts go, `items` stay only where the page has its own list. */
const reference = (row, id, items = []) => ({ ...row, ...emptyContent, shared_section_id: id, items })
const added = (type, background, content) => ({ id: null, type, visible: true, background, shared_section_id: null, ...emptyContent, ...content })

const isWhyGuide = s => s.type === 'icon_cards' && (s.shared_section_id === SHARED.whyGuide || /one guide, start to finish/i.test(s.heading ?? ''))

/** `extra` = what the plan adds to a page by hand (pages-group1.mjs): new sections by role, new content by role. */
export function planPage(def, page, today, extra = {}) {
  const { kind } = def
  const notes = []
  const roles = rolesOf(kind, today)

  // A hub or region with a season has no "Why a local guide"; a page never has two seasons.
  const dropped = new Set()
  for (const s of today) {
    if (kind !== 'C' && isWhyGuide(s) && ([...roles.values()].includes('when') || extra.add?.when != null)) dropped.add(s.id)
    if (WHEN.has(s.type) && roles.get(s.id) !== 'when') dropped.add(s.id)
    if (isEmptyGuides(s)) dropped.add(s.id)
  }

  const slots = new Map(ORDER[kind].map(role => [role, null]))
  const beside = new Map()
  let after = null
  for (const s of today) {
    if (dropped.has(s.id)) { notes.push(`removed: ${s.type}`); continue }
    let role = roles.get(s.id)
    // On a hub without a season, "Why a local guide" stands in the season's place.
    if (role == null && kind === 'A' && isWhyGuide(s)) role = 'when'
    if (role == null) {
      beside.set(after, [...(beside.get(after) ?? []), isWhyGuide(s) && s.shared_section_id == null ? reference(s, SHARED.whyGuide) : s])
      if (s.type !== 'offer_summary') notes.push(`kept beside ${after ?? 'the top'}: ${s.type}${s.visible ? '' : ' (hidden)'}`)
      continue
    }
    slots.set(role, s)
    after = role
  }

  const fixed = {
    suggestion: ['suggestion', 'grain', SHARED.suggestion],
    booking: ['step_cards', 'cream', SHARED.booking],
    ...(kind === 'C' ? {} : { not_sure: ['cta_band', 'salmon_band', SHARED.notSure] }),
    ...(def.multi ? { stay: ['photo_split', 'cream', SHARED.stay] } : {}),
  }
  const had = new Set([...slots].filter(([, s]) => s != null).map(([role]) => role))
  for (const [role, [type, background, id]] of Object.entries(fixed)) {
    slots.set(role, { ...reference(slots.get(role) ?? added(type, background), id), visible: true })
  }

  const guides = slots.get('guides')
  if (guides != null) slots.set('guides', reference(guides, SHARED.guides, guides.shared_section_id == null ? guides.items : []))
  const faq = slots.get('faq')
  if (faq != null) slots.set('faq', reference(faq, SHARED.faq, faq.items.filter(q => !RESPONSIBLE.test(q.question))))

  if (kind === 'C') {
    const box = slots.get('price') ?? added('offer_summary', 'cream', {})
    const own = { facts: [], price_from_cents: null, currency: 'USD', price_unit: null, cta_note: null, footnote: null, ...box.items[0] }
    // The points and the word "From" are written in code now.
    delete own.promises
    delete own.price_label
    slots.set('price', { ...box, visible: true, items: [own] })
  }
  if (slots.get('when') != null) slots.set('when', { ...slots.get('when'), visible: true })
  for (const [role, content] of Object.entries(extra.add ?? {})) {
    if (slots.get(role) == null) slots.set(role, added(content.type, content.background ?? 'cream', content))
  }
  for (const [role, change] of Object.entries(extra.change ?? {})) {
    if (slots.get(role) != null) slots.set(role, { ...slots.get(role), ...change(slots.get(role)) })
  }

  // The price box stands first: what opened the page before it follows the box.
  const top = beside.get(null) ?? []
  const rows = kind === 'C' ? [] : [...top]
  for (const role of ORDER[kind]) {
    const s = slots.get(role)
    if (s != null) rows.push({ ...s, role })
    if (role === 'price') rows.push(...top)
    rows.push(...(beside.get(role) ?? []))
    if (s != null && !had.has(role)) notes.push(`added: ${role}`)
    if (s == null && role !== 'stay') notes.push(`missing: ${role}`)
  }
  // The price box needs a button. Several days are planned in the page's plan form, or in its inquiry form
  // where it has no plan form; the other trips ask for their dates (tj, 2026-12-26).
  const button = kind !== 'C' ? {}
    : def.multi ? { cta_label: 'Plan your trip', cta_href: slots.get('next')?.type === 'plan_form' ? '#ask' : '#zapytanie' }
      : page.cta_label == null ? { cta_label: 'Check availability', cta_href: '#zapytanie' } : {}
  return {
    path: def.path, kind, id: page.id,
    page: { ...button, ...extra.page },
    rows: rows.map((r, position) => ({ ...r, position })),
    removed: today.filter(s => dropped.has(s.id)).map(s => s.id),
    notes,
  }
}
