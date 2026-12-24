/**
 * Reads one offer file (FA-A.36): its text, the model's answer, and our check of every quote in it.
 * SERVER-ONLY, on the site. Nothing is written here: the panel records the result.
 *
 * A value reaches the panel only when each passage it is based on stands in the file, and the page is the
 * one our code found it on. One passage that is not there empties the whole field: showing one house of
 * two would look like there was no choice.
 */
import { z } from 'zod'
import { offerFileAnswer, OfferFileReadError, type AskOfferFile, type OfferFileEntry } from '../ai/read-offer-file'
import { OFFER_FIELDS, OFFER_VALUE_MAX, parseOfferDates, type OfferFieldName, type OfferOption } from './fields'
import { hasReadableText, offerFileText } from './file-text'
import { quoteFinder, type FilePage } from './find-quote'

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

const sameText = (text: string) => text.toLowerCase().replace(/\s+/g, ' ')

/** Null: a passage is not in the file, or the value is not one the field can hold. */
function checkEntry(field: OfferFieldName, entry: OfferFileEntry, find: (quote: string) => FilePage | null): OfferOption | null {
  const value = entry.value.trim()
  const quotes = [...new Set(entry.quotes.map(q => q.trim()))]
  if (value === '' || value.length > OFFER_VALUE_MAX || quotes.length === 0 || quotes.length > MAX_PASSAGES) return null
  if (field === 'dates' && !datesStandIn(value, quotes)) return null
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
