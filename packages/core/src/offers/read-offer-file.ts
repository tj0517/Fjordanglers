/**
 * Reads one offer file (FA-A.36): its text, the model's answer, and our check of every quote in it.
 * SERVER-ONLY, on the site. Nothing is written here: the panel records the result.
 *
 * A value reaches the panel only when each passage it is based on stands in the file, and the page is the
 * one our code found it on. Dates and numbers also have to follow from those passages. One passage that is
 * not there empties the whole field: showing one house of two would look like there was no choice.
 */
import { z } from 'zod'
import { offerFileAnswer, OfferFileReadError, type AskOfferFile, type OfferFileEntry } from '../ai/read-offer-file'
import { OFFER_FIELDS, OFFER_VALUE_MAX, parseOfferDates, type OfferFieldName, type OfferOption } from './fields'
import { hasReadableText, offerFileText } from './file-text'
import { quoteFinder, tidy, type FilePage } from './find-quote'

/** The limits of the table (client_offer_options_ok). */
const MAX_OPTIONS = 12
const MAX_PASSAGES = 40

const count = z.number().int().min(0)
const option = z.object({
  value:    z.string().trim().min(1).max(OFFER_VALUE_MAX),
  passages: z.array(z.object({ quote: z.string().trim().min(1).max(OFFER_VALUE_MAX), page: z.number().int().min(1).nullable() })).min(1).max(MAX_PASSAGES),
})
/** What the site answers, checked again where it arrives. A field left out is not in the file. */
export const OfferFileReadingSchema = z.object({
  state:  z.enum(['done', 'no_text']),
  fields: z.partialRecord(z.enum(OFFER_FIELDS), z.array(option).max(MAX_OPTIONS)),
  model:  z.string().min(1).nullable(),
  usage:  z.object({ inputTokens: count, outputTokens: count }),
})
export type OfferFileReading = z.infer<typeof OfferFileReadingSchema>

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * A date is put into a form of ours, so the quote alone does not prove it: the days and the year have to
 * stand in the passages as numbers of their own, and the month too when they name months in English.
 */
function datesStandIn(value: string, quotes: string[]): boolean {
  const dates = parseOfferDates(value)
  if (dates == null) return false
  const said = quotes.join(' ')
  const numbers = new Set(said.match(/\d+/g)?.map(Number))
  const months = MONTH_NAMES.flatMap((name, i) => (new RegExp(`(?<![A-Za-z])(?:${name}|${name.toUpperCase()})`).test(said) ? [i + 1] : []))
  return [dates.from, dates.to].every(date => {
    const year = date.startsWith('--') ? null : Number(date.slice(0, 4))
    return numbers.has(Number(date.slice(-2)))
      && (months.length === 0 || months.includes(Number(date.slice(-5, -3))))
      && (year == null || numbers.has(year) || numbers.has(year % 100))
  })
}

const UNITS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const NUMBER_WORDS = new Map([['zero', 0], ...[...UNITS, ...TEENS].map((word, i): [string, number] => [word, i + 1]), ...TENS.map((word, i): [string, number] => [word, (i + 2) * 10])])
/** A number that stands by itself: not the 4 of "14", "4.5", "4th" or "4:30", nor the "one" of "someone" or "twenty-one". */
const NUMBER = new RegExp(
  `(?<![\\p{L}\\p{N}]|\\d[.,:])(?:(?<digits>\\d+(?:[.,]\\d+)?)(?![.,:]?\\d)|(?<tens>${TENS.join('|')})[-‐‑\\s]+(?<unit>${UNITS.join('|')})|(?<word>${[...NUMBER_WORDS.keys()].join('|')}))(?![\\p{L}\\p{N}])`, 'giu')

const numbersIn = (text: string) => [...text.matchAll(NUMBER)].map(({ groups = {} }) =>
  groups.digits != null ? Number(groups.digits.replace(',', '.'))
    : [groups.tens, groups.unit, groups.word].reduce((sum, word) => sum + (NUMBER_WORDS.get(word?.toLowerCase()) ?? 0), 0))

const NUMBER_ALONE: readonly OfferFieldName[] = ['fishing_days', 'guides']
const COUNTS: readonly OfferFieldName[] = [...NUMBER_ALONE, 'anglers']

/**
 * A real passage does not prove the number put next to it: "5" from "4 days of fishing". Every number of
 * the value has to stand in its own passages, in digits or as an English word. A number we cannot make
 * out ("4th", "½") proves nothing and is not let through either.
 */
function numbersStandIn(field: OfferFieldName, value: string, quotes: string[]): boolean {
  if (NUMBER_ALONE.includes(field) && !/^\d+(?:[.,]\d+)?$/.test(value)) return false
  if (/\p{N}/u.test(value.replace(NUMBER, ''))) return false
  const said = new Set(quotes.flatMap(quote => numbersIn(tidy(quote))))
  return numbersIn(value).every(number => said.has(number))
}

const sameText = (text: string) => text.toLowerCase().replace(/\s+/g, ' ')

/** Null: a passage is not in the file, or the value does not follow from it or is not one the field can hold. */
function checkEntry(field: OfferFieldName, entry: OfferFileEntry, find: (quote: string) => FilePage | null): OfferOption | null {
  const value = entry.value.trim()
  const quotes = [...new Set(entry.quotes.map(q => q.trim()))]
  if (value === '' || value.length > OFFER_VALUE_MAX || quotes.length === 0 || quotes.length > MAX_PASSAGES) return null
  if (field === 'dates' && !datesStandIn(value, quotes)) return null
  if (COUNTS.includes(field) && !numbersStandIn(field, value, quotes)) return null
  const passages = quotes.map(quote => {
    const page = quote.length > OFFER_VALUE_MAX ? null : find(quote)
    return page == null ? null : { quote, page: page.page }
  })
  return passages.every(p => p != null) ? { value, passages } : null
}

export function checkOfferAnswer(raw: unknown, pages: readonly FilePage[]): { fields: OfferFileReading['fields']; rejected: OfferFieldName[] } {
  const parsed = offerFileAnswer.safeParse(raw)
  if (!parsed.success) throw new OfferFileReadError('the answer does not match the schema')
  const find = quoteFinder(pages)
  const fields: OfferFileReading['fields'] = {}
  const rejected: OfferFieldName[] = []
  for (const field of OFFER_FIELDS) {
    const entries = parsed.data[field]
    if (entries.length === 0) continue
    const options = entries.length > MAX_OPTIONS ? [null] : entries.map(entry => checkEntry(field, entry, find))
    const checked = options.filter(o => o != null)
    if (checked.length < options.length) { rejected.push(field); continue }
    fields[field] = checked.filter((o, i) => checked.findIndex(other => sameText(other.value) === sameText(o.value)) === i)
  }
  return { fields, rejected }
}

export async function readOfferFile(bytes: Uint8Array, ext: 'pdf' | 'docx', ask: AskOfferFile): Promise<OfferFileReading> {
  const pages = await offerFileText(bytes, ext)
  if (!hasReadableText(pages)) return { state: 'no_text', fields: {}, model: null, usage: { inputTokens: 0, outputTokens: 0 } }
  const { answer, usage, model } = await ask({ pdf: ext === 'pdf' ? bytes : null, text: pages.map(p => p.text).join('\n') })
  const { fields, rejected } = checkOfferAnswer(answer, pages)
  // Names of fields only, never what they say.
  if (rejected.length > 0) console.warn('[offer-file] not in the file, left empty:', rejected.join(', '))
  return { state: 'done', fields, model, usage }
}
