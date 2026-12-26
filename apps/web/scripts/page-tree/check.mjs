#!/usr/bin/env node
/**
 * FA-7.25 — renders every page of the tree and checks what a visitor reads: the order of the sections,
 * no role twice, the shared texts character for character, and no old wording.
 *
 *   node scripts/page-tree/check.mjs <http://localhost:port> [--state <playwright storageState.json>] [path …]
 *
 * Hidden pages are read through their preview, which needs an admin's session (`--state`). The order and
 * the texts below are written out again on purpose, not imported from plan.mjs: the check must not agree
 * with the plan because it shares its mistakes. The texts are also compared with the task file.
 */
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { NORDIC } from './nordic.mjs'
import { PAGES } from './plan.mjs'

const HUB_ORDER = ['choose', 'suggestion', 'when', 'guides', 'booking', 'faq', 'not_sure', 'read']
const TRIP_ORDER = ['price', 'trip', 'choose', 'when', 'stay', 'guides', 'booking', 'faq', 'next', 'more']

const S1 = [
  'Not sure which trip?', 'Let a local guide pick the trip for you',
  'Tell us how many days, which fish and when. We pass it to a local guide and send you one suggestion that fits.',
  'Get my suggestion', '3 questions · about a minute',
  'A reply within 24 hours', 'Then one trip, chosen by the guide.', 'Guide, area and price', 'All in one suggestion.', 'Free to ask', 'No obligation.',
]
const S2 = ['Free, non-binding inquiry', 'Reply within 24 h, personalised offer in a few days', 'Deposit only after your guide confirms the date']
const S3 = ['Who takes you out', 'Independent local guides', 'You talk to the guide who takes you out.']
const S3_END = "Each trip is the guide's own offer. Your agreement is with the guide, who is responsible for what it includes. FjordAnglers books it on their behalf as an intermediary."
const S4 = [
  'Booking', 'How booking works',
  '01', 'Today', 'Tell us the basics', 'Dates, group size, target fish and experience.',
  '02', 'Within 24 h', 'Contact', 'A quick call or message to get the plan right.',
  '03', 'A few days', "Your guide's plan", 'The guide, the waters and the price of the guided days.',
  '04', 'After confirmation', 'Deposit once confirmed', 'This is our booking fee. You pay the rest to your guide.',
]
const S5 = ['Good to know', 'Questions about your fishing trip', 'The ones anglers ask us most.']
const S5_END = [
  'Who is responsible for the trip?',
  "Your guide. Each trip is the guide's own offer, and the guide is responsible for what it includes. FjordAnglers acts as an intermediary and books the trip on the guide's behalf. Your offer shows exactly what is included.",
]
const S6 = [
  'Why a local guide', 'One guide, start to finish',
  'The same guide every day', 'You talk before the trip and fish together.',
  'Water picked for you', 'For your dates and the fish you want.',
  'Built around you', 'Guided days that fit your trip.',
]
const S7 = [
  'Where you stay', 'Accommodation is separate. Your guide can recommend where to stay.',
  'A house by the water', 'Private and self-catering. Good for groups.',
  'A cabin or guesthouse', 'Often with breakfast. Good for couples.',
  'Or keep your own base', 'Your guide plans the day around it.',
  'Accommodation is booked and paid directly with the host. It is not part of the FjordAnglers offer.',
  'Booked and paid directly with the host', 'Your guide can recommend places.',
  'A house for four', 'Example', 'Kitchen, Wi-Fi, washing', 'Typical', 'Water you fish', 'Often close by',
]
const S8 = ['Still not sure which trip fits?', "Tell us three things and we'll suggest one.", 'Get my suggestion']

const OLD = [/from\s*from/i, /Inquiry is free and non-binding/, /We answer within 24 h, with your personalised offer/, /Suggest a trip/, /A short call/, /Talk to your guide before you book/, /No payment until your guide confirms/]

/** Sections a page lacks because its public text has nothing for them; anything else missing is an error. */
const MISSING = {
  '/experiences/punta-arenas': ['read'], '/experiences/tierra-del-fuego': ['read'], '/experiences/bariloche': ['read'],
  '/iceland/multi-day': ['choose'], '/iceland/salmon-day': ['choose'],
  '/experiences/multi-day-trips': ['choose'], '/experiences/adventure-days': ['when'],
  '/patagonia/multi-day': ['choose'], '/patagonia/punta-arenas-multi-day': ['choose'], '/patagonia/bariloche-multi-day-trips': ['choose'],
  '/patagonia/chinook': ['choose'], '/patagonia/sea-run-brown-trout': ['trip', 'choose'], '/patagonia/lake-fly-fishing-boat-puerto-natales': ['choose'],
  '/sweden/trips': ['read'], '/finland/trips': ['read'], '/finland/sea-trout-gulf-of-finland': ['guides'],
}
const STAY = new Set(['/iceland/multi-day', '/experiences/multi-day-trips', '/patagonia/multi-day', '/patagonia/punta-arenas-multi-day', '/patagonia/bariloche-multi-day-trips'])

const task = readFileSync(new URL('../../../../docs/tasks/FA-7.25.md', import.meta.url), 'utf8')
for (const text of [...S1, ...S2, ...S3, S3_END, ...S4, ...S5, ...S5_END, ...S6, ...S7, ...S8]) {
  if (!task.includes(text)) throw new Error(`the check's text is not in the task file: ${text}`)
}

const flat = text => text.replace(/\s+/g, ' ').trim()
/** The texts of an element in reading order, one entry per text node. */
function linesOf(el) {
  const doc = el.ownerDocument
  const walker = doc.createTreeWalker(el, 4)
  const out = []
  for (let n = walker.nextNode(); n != null; n = walker.nextNode()) {
    if (n.parentElement.closest('script, style, noscript, template') == null && flat(n.textContent) !== '') out.push(flat(n.textContent))
  }
  return out
}

const SEASON = ['where_when', 'hub_season', 'salmon_weeks']
function roleOf(type, lines, kind, taken) {
  if (kind === 'trip') {
    if (type === 'trip_cards') return /^More ways to fish/.test(lines[0] ?? '') ? 'more' : 'choose'
    if (type === 'rich_text') return taken.includes('trip') || taken.includes('choose') ? null : 'trip'
    if (type === 'plan_form' || type === 'inquiry_form') return 'next'
    if (type === 'offer_summary') return 'price'
    if (type === 'photo_split') return 'stay'
  } else {
    if (type === 'trip_cards') return 'choose'
    if (type === 'cta_band') return 'not_sure'
    if (type === 'blog_cards') return 'read'
  }
  if (SEASON.includes(type)) return 'when'
  return { suggestion: 'suggestion', guide_portraits: 'guides', step_cards: 'booking', faq: 'faq' }[type] ?? null
}

function same(name, found, wanted, errors) {
  const i = wanted.findIndex((text, n) => found[n] !== text)
  if (i !== -1) errors.push(`${name}: "${found[i] ?? '(nothing)'}" instead of "${wanted[i]}"`)
  else if (found.length !== wanted.length) errors.push(`${name}: extra text "${found[wanted.length]}"`)
}

/** What is wrong with a rendered page: [] = nothing. */
function checkPage(document, path, kind) {
  const errors = []
  const sections = [...document.querySelectorAll('main [data-section-type]')].map(el => ({ el, type: el.dataset.sectionType, lines: linesOf(el) }))
  if (sections.length === 0) return { errors: ['no sections on the page'], order: [], outside: [] }
  const order = []
  const outside = []
  const byRole = {}
  for (const s of sections) {
    // On a hub without a season "Why a local guide" (S6) stands in its place.
    const instead = kind === 'hub' && s.type === 'icon_cards' && s.lines[1] === S6[1] && !sections.some(x => SEASON.includes(x.type))
    const role = instead ? 'when' : roleOf(s.type, s.lines, kind, order)
    if (role == null) { outside.push(`${s.type} after ${order.at(-1) ?? 'the top'}`); continue }
    if (byRole[role] != null) errors.push(`twice: ${role}`)
    byRole[role] ??= s
    order.push(role)
  }
  const wanted = (kind === 'trip' ? TRIP_ORDER : HUB_ORDER).filter(role => !(MISSING[path] ?? []).includes(role) && (role !== 'stay' || STAY.has(path)))
  if (order.join() !== wanted.join()) errors.push(`order: ${order.join(' · ')} — should be ${wanted.join(' · ')}`)

  if (byRole.suggestion) same('S1', byRole.suggestion.lines.slice(0, S1.length), S1, errors)
  if (byRole.price) {
    for (const point of S2) if (byRole.price.lines.filter(l => l === point).length !== 1) errors.push(`S2: "${point}" not exactly once`)
    if (!byRole.price.lines.some(l => /^From$|^From [^\d]*\d|^Price on request$/.test(l))) errors.push('price box: neither "From <price>" nor "Price on request"')
  }
  if (byRole.guides) {
    same('S3', byRole.guides.lines.slice(0, S3.length), S3, errors)
    // The text under the guides (and the water map) shares a wrapper with the section, and no other section does.
    const { el } = byRole.guides
    const block = el.parentElement.querySelectorAll('[data-section-type]').length === 1 ? el.parentElement : el
    if (linesOf(block).at(-1) !== S3_END) errors.push(`S3 end: "${linesOf(block).at(-1)}"`)
  }
  if (byRole.booking) same('S4', byRole.booking.lines, S4, errors)
  if (byRole.faq) {
    same('S5', byRole.faq.lines.slice(0, S5.length), S5, errors)
    same('S5 end', byRole.faq.lines.slice(-S5_END.length), S5_END, errors)
    if (byRole.faq.lines.filter(l => /who is responsible/i.test(l)).length !== 1) errors.push('S5: "Who is responsible" not exactly once')
  }
  const why = sections.find(s => s.type === 'icon_cards' && s.lines[1] === S6[1])
  if (why) same('S6', why.lines, S6, errors)
  if (byRole.stay) {
    const found = byRole.stay.lines.filter(l => !/^[123✓]$/.test(l))
    same('S7', [...found].sort(), [...S7].sort(), errors)
  }
  if (byRole.not_sure) {
    same('S8', byRole.not_sure.lines, S8, errors)
    const href = byRole.not_sure.el.querySelector('a')?.getAttribute('href')
    if (href == null || !href.startsWith('#') || document.getElementById(href.slice(1)) == null) errors.push(`S8: the button leads to ${href}, which is not on the page`)
  }
  const text = linesOf(document.querySelector('main')).join(' ')
  for (const old of OLD) if (old.test(text)) errors.push(`old text: ${text.match(old)[0]}`)
  return { errors, order, outside }
}

const args = process.argv.slice(2)
const at = args.indexOf('--state')
const state = at === -1 ? null : JSON.parse(readFileSync(args.splice(at, 2)[1], 'utf8'))
const [base, ...only] = args
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base ?? '')) throw new Error('the check runs against a local server only')
const cookie = (state?.cookies ?? []).filter(c => ['localhost', '127.0.0.1'].includes(c.domain)).map(c => `${c.name}=${c.value}`).join('; ')

const all = [
  ...PAGES.map(p => ({ path: p.path, url: p.path, kind: p.kind === 'C' ? 'trip' : 'hub' })),
  ...NORDIC.map(p => ({ path: `/${p.hub_slug}/${p.slug}`, url: `/${p.hub_slug}/${p.slug}/preview`, kind: p.slug === 'trips' ? 'hub' : 'trip' })),
].filter(p => only.length === 0 || only.includes(p.path))

/** no-cache: the dev server renders from the database instead of its five-minute copy. It also restarts by
 *  itself when it runs low on memory, so a broken connection is tried again; an answer never is. */
async function read(url, tries = 6) {
  try {
    const res = await fetch(base + url, { headers: { cookie, 'cache-control': 'no-cache' }, redirect: 'manual' })
    return { status: res.status, html: await res.text() }
  } catch (error) {
    if (tries === 0) throw error
    await new Promise(resolve => setTimeout(resolve, 3000))
    return read(url, tries - 1)
  }
}

let bad = 0
const queue = [...all]
const results = new Map()
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let p = queue.shift(); p != null; p = queue.shift()) {
    const { status, html } = await read(p.url)
    results.set(p.path, status === 200
      ? checkPage(new JSDOM(html).window.document, p.path, p.kind)
      : { errors: [`answers ${status}`], order: [], outside: [] })
  }
}))
for (const { path } of all) {
  const { errors, order, outside } = results.get(path)
  if (errors.length > 0) bad++
  console.log(`${errors.length === 0 ? 'ok ' : 'BAD'} ${path}  ${order.join(' · ')}${outside.length > 0 ? `\n      outside the order: ${outside.join(', ')}` : ''}${errors.map(e => `\n      ✗ ${e}`).join('')}`)
}
console.log(`\n${all.length - bad} of ${all.length} pages pass`)
process.exitCode = bad === 0 ? 0 : 1
