/**
 * The season page at /2027 (FA-7.20): every text on it, the mail that confirms a sign-up and the page
 * behind that mail's link. The texts live in `site_pages.texts` as one flat object of strings, edited in
 * the panel ("2027 page"); the seed is in the migration and there is no copy in code — a page without a
 * valid row is a 404, never a page with old words.
 *
 * Pure: zod only — the site reads with it, the panel draws its form from the list and checks with it.
 */
import { z } from 'zod'
import { getHubForSlug } from '../destinations'

export const SEASON_PAGE_SLUG = '2027'
export const SEASON_PAGE_PATH = `/${SEASON_PAGE_SLUG}`

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const
const MONTH_KEYS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'] as const

type Field = { key: string; label: string; max: number; rows?: number; optional?: true; hint?: string }

const month = <K extends string>(key: K, label: string) => ({ key, label, max: 400, rows: 3, hint: 'One species per line, best first: species | places.' } as const)

/** The form of the panel, in the order of the page. */
export const SEASON_PAGE_GROUPS = [
  { title: 'Top of the page', fields: [
    { key: 'heroTitle', label: 'Title', max: 60, rows: 2 },
    { key: 'heroText', label: 'Text', max: 300, rows: 3 },
    { key: 'heroButton', label: 'Button', max: 40 },
    { key: 'lightsLastDay', label: 'Christmas lights and snow: last day', max: 10, optional: true, hint: 'YYYY-MM-DD. They go off after this day. Empty: no lights.' },
  ] },
  { title: 'Season one', fields: [
    { key: 'oneHeading', label: 'Heading', max: 80 },
    { key: 'oneText', label: 'Text', max: 600, rows: 4 },
    { key: 'stat1Number', label: 'Number 1', max: 8 },
    { key: 'stat1Label', label: 'Label 1', max: 30 },
    { key: 'stat2Number', label: 'Number 2', max: 8 },
    { key: 'stat2Label', label: 'Label 2', max: 30 },
    { key: 'stat3Number', label: 'Number 3', max: 8 },
    { key: 'stat3Label', label: 'Label 3', max: 30 },
  ] },
  { title: 'Season one crew (discount sign-up)', fields: [
    { key: 'crewAmount', label: 'Discount', max: 8 },
    { key: 'crewAmountLabel', label: 'Under the discount', max: 40 },
    { key: 'crewHeading', label: 'Heading', max: 80 },
    { key: 'crewText', label: 'Text', max: 400, rows: 4 },
    { key: 'crewEmailLabel', label: 'Label of the e-mail field', max: 60 },
    { key: 'crewButton', label: 'Button', max: 40 },
    { key: 'crewConsent', label: 'Conditions and consent', max: 500, rows: 4, hint: 'Stored with every sign-up as the text the person agreed to.' },
    { key: 'crewDone', label: 'After the sign-up', max: 300, rows: 3 },
    { key: 'crewLastDay', label: 'Last day of the offer', max: 10, hint: 'YYYY-MM-DD. The block disappears after this day.' },
  ] },
  { title: 'The plan', fields: [
    { key: 'planHeading', label: 'Heading', max: 60, rows: 2 },
    { key: 'planText', label: 'Text', max: 600, rows: 4 },
    { key: 'planLink', label: 'Link to the sign-up', max: 40 },
  ] },
  { title: 'Pick your month', fields: [
    { key: 'monthsHeading', label: 'Heading', max: 60 },
    { key: 'monthsText', label: 'Text', max: 200, rows: 2 },
    { key: 'monthsLink', label: 'Link to the trips', max: 30 },
    month('january', 'January'), month('february', 'February'), month('march', 'March'), month('april', 'April'),
    month('may', 'May'), month('june', 'June'), month('july', 'July'), month('august', 'August'),
    month('september', 'September'), month('october', 'October'), month('november', 'November'), month('december', 'December'),
    { key: 'newHeading', label: 'New locations: name', max: 40 },
    { key: 'newText', label: 'New locations: text', max: 100 },
    { key: 'newLink', label: 'New locations: link to the sign-up', max: 30 },
    { key: 'newMonths', label: 'New locations: months', max: 40, optional: true, hint: 'Numbers with commas, for example 4,5,6. Empty: not shown.' },
  ] },
  { title: 'Newsletter sign-up', fields: [
    { key: 'signHeading', label: 'Heading', max: 80 },
    { key: 'signText', label: 'Text', max: 400, rows: 3 },
    { key: 'signEmailLabel', label: 'Label of the e-mail field', max: 60 },
    { key: 'signButton', label: 'Button', max: 40 },
    { key: 'signConsent', label: 'Consent', max: 500, rows: 4, hint: 'Stored with every sign-up as the text the person agreed to.' },
    { key: 'signDone', label: 'After the sign-up', max: 300, rows: 3 },
    { key: 'ticketNumber', label: 'Ticket: large text', max: 8 },
    { key: 'ticketText', label: 'Ticket: small text', max: 60, rows: 2 },
  ] },
  { title: 'End of the page', fields: [
    { key: 'signatureName', label: 'Signature', max: 60 },
    { key: 'signatureRole', label: 'Under the signature', max: 60 },
    { key: 'askText', label: 'Question', max: 100 },
    { key: 'askLink', label: 'Link to the trips', max: 40 },
  ] },
  { title: 'Confirmation e-mail', fields: [
    { key: 'mailSubject', label: 'Subject', max: 120 },
    { key: 'mailHeading', label: 'Heading', max: 100 },
    { key: 'mailText', label: 'Text', max: 800, rows: 4 },
    { key: 'mailButton', label: 'Button', max: 40 },
    { key: 'mailNote', label: 'Under the button', max: 300, rows: 2 },
  ] },
  { title: 'Page behind the link in the e-mail', fields: [
    { key: 'confirmHeading', label: 'Heading', max: 80 },
    { key: 'confirmText', label: 'Text', max: 300, rows: 2 },
    { key: 'confirmButton', label: 'Button', max: 40 },
    { key: 'confirmedHeading', label: 'Confirmed: heading', max: 80 },
    { key: 'confirmedText', label: 'Confirmed: text', max: 400, rows: 3 },
    { key: 'expiredHeading', label: 'Old link: heading', max: 80 },
    { key: 'expiredText', label: 'Old link: text', max: 300, rows: 2 },
  ] },
  { title: 'Google and shared links', fields: [
    { key: 'metaTitle', label: 'Title', max: 70 },
    { key: 'metaDescription', label: 'Description', max: 200, rows: 2 },
  ] },
] as const satisfies readonly { title: string; fields: readonly Field[] }[]

const FIELDS = SEASON_PAGE_GROUPS.flatMap(group => [...group.fields])
export type SeasonPageKey = (typeof FIELDS)[number]['key']
export type SeasonPageTexts = Record<SeasonPageKey, string>

/** The fields drawn as one line: a line break in them would break a heading, a header or a button. */
const isLine = (field: Field) => field.rows == null

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value)

function problemOf(field: Field, value: string): string | null {
  if (value === '') return field.optional === true ? null : 'Required.'
  if (value.length > field.max) return `At most ${field.max} characters.`
  if (isLine(field) && /[\r\n]/.test(value)) return 'One line only.'
  if ((field.key === 'crewLastDay' || field.key === 'lightsLastDay') && !isDay(value)) return 'A date as YYYY-MM-DD.'
  if (field.key === 'newMonths' && !value.split(',').every(m => /^([1-9]|1[0-2])$/.test(m.trim()))) return 'Month numbers 1 to 12, with commas.'
  if ((MONTH_KEYS as readonly string[]).includes(field.key) && !value.split('\n').every(line => /^[^|]*\S[^|]*\|[^|]*\S[^|]*$/.test(line))) {
    return 'Each line: species | places.'
  }
  return null
}

export type SeasonPageErrors = Partial<Record<SeasonPageKey, string>>

/** Unknown input to texts that can be a page, or what is wrong with each field. Unknown keys are dropped. */
export function checkSeasonPageTexts(input: unknown): { ok: true; texts: SeasonPageTexts } | { ok: false; errors: SeasonPageErrors } {
  const given = z.record(z.string(), z.unknown()).safeParse(input)
  const errors: SeasonPageErrors = {}
  const texts = Object.fromEntries(FIELDS.map((field: Field) => {
    const raw = given.success ? given.data[field.key] : undefined
    const value = typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').trim() : ''
    const problem = problemOf(field, value)
    if (problem != null) errors[field.key as SeasonPageKey] = problem
    return [field.key, value]
  })) as SeasonPageTexts
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, texts }
}

// ─── What the page draws from the texts ───────────────────────────────────────

export type SeasonMonth = { name: string; rows: { species: string; places: string; href: string }[]; isNew: boolean }

/** The places a month can name, and where their trips are. */
const PLACES = [['Iceland', 'iceland'], ['New Zealand', 'new-zealand'], ['Patagonia', 'patagonia'], ['Norway', 'norway'], ['Sweden', 'sweden'], ['Finland', 'finland']] as const

/** One place named: its hub. Several, or none the site knows: all trips. */
function tripsHref(places: string): string {
  const named = PLACES.filter(([name, slug]) => places.includes(name) && getHubForSlug(slug) != null)
  return named.length === 1 ? `/${named[0][1]}` : '/trips'
}

export function seasonMonths(texts: SeasonPageTexts): SeasonMonth[] {
  const fresh = new Set(texts.newMonths.split(',').map(m => Number(m.trim())))
  return MONTHS.map((name, i) => ({
    name,
    isNew: fresh.has(i + 1),
    rows: texts[MONTH_KEYS[i]].split('\n').map(line => {
      const [species = '', places = ''] = line.split('|').map(part => part.trim())
      return { species, places, href: tripsHref(places) }
    }),
  }))
}

/** A last day counts to its end in Poland, where FjordAnglers is. An empty one is over. */
const untilEndOf = (day: string, now: Date) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }) <= day

export const crewOfferOpen = (texts: Pick<SeasonPageTexts, 'crewLastDay'>, now: Date = new Date()): boolean => untilEndOf(texts.crewLastDay, now)

/** Christmas lights on the cast line and snow, on the page and behind the confirmation link. */
export const lightsOn = (texts: Pick<SeasonPageTexts, 'lightsLastDay'>, now: Date = new Date()): boolean => untilEndOf(texts.lightsLastDay, now)
