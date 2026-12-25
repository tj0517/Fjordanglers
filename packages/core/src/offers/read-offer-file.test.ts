/** Reading an offer file (FA-A.36): its text, the check of every quote, and what the model's answer can do. */
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { offerFileAnswer, type AskOfferFile, type OfferFileAnswer, type OfferFileInput } from '../ai/read-offer-file'
import { answerTo } from '../testing/offer-answers'
import { pdfFile, plainZip } from '../testing/office-files'
import { INVENTED_OFFERS, inventedOffer, offerBytes, offerDocx, offerPdf, scannedPdf, wordFile } from '../testing/offer-files'
import { mentionsPrice, OFFER_FIELDS, offerFieldText, otherConfirmedDates, parseOfferDates } from './fields'
import { hasReadableText, offerFileText } from './file-text'
import { quoteFinder } from './find-quote'
import { checkOfferAnswer, readOfferFile } from './read-offer-file'

const NOTHING = Object.fromEntries(OFFER_FIELDS.map(f => [f, []])) as unknown as OfferFileAnswer
const saying = (fields: Partial<OfferFileAnswer>): AskOfferFile => async () => ({
  answer: { ...NOTHING, ...fields }, usage: { inputTokens: 10, outputTokens: 5 }, model: 'test',
})
const page = (text: string, number: number | null = 1) => [{ page: number, text }]
const stands = (quote: string, text: string) => quoteFinder(page(text))(quote) != null

describe('the text of a file', () => {
  it.each(INVENTED_OFFERS.flatMap(offer => (['pdf', 'docx'] as const).map(ext => [offer.name, ext, offer] as const)))(
    '%s as %s: every line is found, a PDF on its own page, a Word file without a page', async (_name, ext, offer) => {
      const find = quoteFinder(await offerFileText(offerBytes(offer, ext), ext))
      offer.pages.forEach((lines, i) => {
        for (const line of lines.filter(l => l !== '')) expect(find(line), line).toMatchObject({ page: ext === 'pdf' ? i + 1 : null })
      })
    })

  it('Word: runs of one word join, cells and breaks separate, deleted text and the old copy of a text box are left out', async () => {
    const [{ text }] = await offerFileText(wordFile(
      '<w:p><w:r><w:t>Hús</w:t></w:r><w:r><w:t>ey</w:t></w:r><w:r><w:tab/><w:t>&amp; more &#x2013; &lt;b&gt;</w:t></w:r></w:p>'
      + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>4</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
      + '<w:p><w:del><w:r><w:t>gone</w:t><w:delText>gone</w:delText></w:r></w:del><mc:Fallback><w:t>copy</w:t></mc:Fallback><w:r><w:t>one</w:t><w:br/><w:t>two</w:t></w:r></w:p>',
    ), 'docx')
    expect(text).toContain('Húsey\t& more – <b>')
    expect(text).not.toMatch(/gone|copy|42/)
    expect(text).toMatch(/one\ntwo/)
  })

  it('a scan has no readable text', async () => {
    expect(hasReadableText(await offerFileText(scannedPdf(), 'pdf'))).toBe(false)
  })

  it('RED: broken, locked, foreign and oversized files are refused, not crashed on', async () => {
    const types = (part: string) => `<Types><Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
    const bomb = zipSync({
      '[Content_Types].xml': strToU8(types('word/document.xml')),
      'word/document.xml': strToU8(`<w:document><w:t>${' '.repeat(21 * 1024 * 1024)}</w:t></w:document>`),
    })
    expect(bomb.length).toBeLessThan(100_000)
    // The archive says the document is 10 bytes long; what is unpacked is counted, not what it says.
    const lying = bomb.slice()
    const view = new DataView(lying.buffer)
    for (let at = 0; at < lying.length - 4; at++) {
      if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, 10, true)
      if (view.getUint32(at, true) === 0x04034b50) view.setUint32(at + 22, 10, true)
    }
    const longPdf = offerPdf(Array.from({ length: 101 }, () => ['a page']))
    for (const [bytes, ext] of [
      [pdfFile(), 'pdf'], [offerBytes(inventedOffer('complete')).slice(0, 300), 'pdf'], [longPdf, 'pdf'], [new Uint8Array(), 'pdf'],
      [bomb, 'docx'], [lying, 'docx'], [plainZip(), 'docx'], [offerDocx([['x']]).slice(0, 200), 'docx'], [new Uint8Array(), 'docx'],
    ] as const) await expect(offerFileText(bytes, ext)).rejects.toMatchObject({ name: 'OfferFileError' })
  })
})

describe('a quote', () => {
  it('is found across what only layout did', () => {
    expect(stands('four full days of fishing', 'four  full\ndays of fish-\ning')).toBe(true)
    expect(stands('five fine flies', 'ﬁve ﬁne ﬂies')).toBe(true)
    expect(stands('Húsey', 'Hu\u0301sey')).toBe(true)
    expect(stands('dry-fly days', 'dry-\nfly days')).toBe(true)
    expect(stands('6–9 May 2027', 'When: 6–9\u00A0May 2027, four')).toBe(true)
  })
  it.each([
    ['one digit changed', '6–8 May 2027', '6–9 May 2027'],
    ['a letter changed', 'four angler', 'four anglers'],
    ['words left out', 'four days', 'four full days'],
    ['part of a number', '2 days', '12 days'],
    ['part of a decimal', '5 days', '1.5 days'],
    ['the start of a longer number', 'Day 1', 'Day 12'],
    ['two numbers read as one', '12 guides', '1 2 guides'],
    ['one number read as two', '1 2 guides', '12 guides'],
    ['part of a word', 'land', 'Iceland'],
    ['part of a split word', 'land', 'Ice-\nland'],
    ['another letter case', 'four', 'Four'],
    ['nothing but signs', '–', '6–9 May'],
    ['empty', '', 'anything'],
  ])('RED: %s', (_what, quote, text) => { expect(stands(quote, text)).toBe(false) })
})

describe('the answer of the model is checked', () => {
  const TEXT = page('6–9 May 2027. Four anglers. House A by the lake. House B in town.', 3)
  const check = (fields: Partial<OfferFileAnswer>) => checkOfferAnswer({ ...NOTHING, ...fields }, TEXT)

  it('a value keeps its quotes, with the page our code found', () => {
    expect(check({ anglers: [{ value: '4 anglers', quotes: ['Four anglers'] }] })).toEqual({
      fields: { anglers: [{ value: '4 anglers', passages: [{ quote: 'Four anglers', page: 3 }] }] }, rejected: [],
    })
  })
  it.each<[string, Partial<OfferFileAnswer>]>([
    ['a quote that is not in the file', { anglers: [{ value: '5 anglers', quotes: ['Five anglers'] }] }],
    ['one digit of the quote changed', { dates: [{ value: '2027-05-06/2027-05-08', quotes: ['6–8 May 2027'] }] }],
    ['one of two quotes not in the file', { anglers: [{ value: '4', quotes: ['Four anglers', 'and a friend'] }] }],
    ['no quote', { anglers: [{ value: '4', quotes: [] }] }],
    ['one house of two without its quote', { lodging: [{ value: 'A', quotes: ['House A by the lake'] }, { value: 'C', quotes: ['House C'] }] }],
    ['a date its quote does not say', { dates: [{ value: '2027-05-07/2027-05-10', quotes: ['6–9 May 2027'] }] }],
    ['a month its quote does not say', { dates: [{ value: '2027-06-06/2027-06-09', quotes: ['6–9 May 2027'] }] }],
    ['a year its quote does not say', { dates: [{ value: '2027-05-06/2027-05-09', quotes: ['6–9 May'] }] }],
    ['dates in no form of ours', { dates: [{ value: '6–9 May 2027', quotes: ['6–9 May 2027'] }] }],
  ])('RED: %s: the field stays empty', (_what, fields) => {
    expect(check(fields)).toEqual({ fields: {}, rejected: Object.keys(fields) })
  })
  // The passage itself is in the file each time: only the number is in question.
  const count = (field: 'fishing_days' | 'anglers' | 'guides', value: string, quotes: string[]) =>
    checkOfferAnswer({ ...NOTHING, [field]: [{ value, quotes }] }, page(quotes.join('.\n')))
  it.each<[Parameters<typeof count>[0], string, ...string[]]>([
    ['fishing_days', '5', '4 days of fishing'],
    ['anglers', '2 anglers, 1 companion', 'two anglers'],
    ['anglers', '5 anglers', 'Four anglers'],
    ['guides', '1', 'twenty-one guides'],
    ['guides', '4', 'fourteen guides'],
    ['fishing_days', '4', '14 days'],
    ['fishing_days', '4', '4.5 days'],
    ['fishing_days', '5', '4.5 days'],
    ['fishing_days', '4', 'fishing until the 4th'],
    ['fishing_days', '8', 'out at 8:30 every day'],
    ['guides', '1', 'someone from our team'],
    ['anglers', '4th angler', 'the 4th angler'],
    ['guides', '2 guides', '2 guides'],
    ['fishing_days', 'four', 'four days'],
    ['fishing_days', '4–5', '4–5 days'],
  ])('RED: %s "%s" does not follow from "%s": the field stays empty', (field, value, ...quotes) => {
    expect(quotes.every(quote => stands(quote, quotes.join('.\n')))).toBe(true)
    expect(count(field, value, quotes)).toEqual({ fields: {}, rejected: [field] })
  })
  it.each<[Parameters<typeof count>[0], string, ...string[]]>([
    ['fishing_days', '4', 'four days'],
    ['fishing_days', '4', '4-day trip'],
    ['fishing_days', '5', 'ﬁve days'],
    ['fishing_days', '4.5', '4,5 days'],
    ['guides', '21', 'Twenty-one guides'],
    ['anglers', '2 anglers, 1 companion', 'two anglers', 'one companion'],
    ['anglers', 'Two anglers', '2 anglers'],
    ['anglers', 'a family', 'a family'],
  ])('%s "%s" follows from "%s"', (field, value, ...quotes) => {
    expect(count(field, value, quotes)).toMatchObject({ fields: { [field]: [{ value }] }, rejected: [] })
  })
  it('RED: one of two options with a number its quote does not say empties the field', () => {
    expect(checkOfferAnswer({ ...NOTHING, guides: [{ value: '1', quotes: ['one guide'] }, { value: '3', quotes: ['two guides'] }] }, page('one guide or two guides')))
      .toEqual({ fields: {}, rejected: ['guides'] })
  })
  it('the same value twice is one, not a choice', () => {
    const { fields } = check({ lodging: [{ value: 'House A', quotes: ['House A by the lake'] }, { value: 'house  a', quotes: ['House A by the lake'] }] })
    expect(fields.lodging).toHaveLength(1)
  })
  it('RED: an answer of another shape is refused; a price or a tick in it goes nowhere', () => {
    expect(() => checkOfferAnswer({ anglers: 'four' }, TEXT)).toThrow('does not match the schema')
    const parsed = offerFileAnswer.parse({ ...NOTHING, price: [{ value: '1 EUR', quotes: ['x'] }], confirmed: true, publish: true })
    expect(Object.keys(parsed).sort()).toEqual([...OFFER_FIELDS].sort())
  })
})

describe('readOfferFile', () => {
  it('a PDF goes to the model as the file, a Word document as its text', async () => {
    const seen: OfferFileInput[] = []
    const ask: AskOfferFile = async file => { seen.push(file); return saying({})(file) }
    const offer = inventedOffer('complete')
    const bytes = offerBytes(offer)
    await readOfferFile(bytes, 'pdf', ask)
    await readOfferFile(offerBytes(offer, 'docx'), 'docx', ask)
    expect(seen[0].pdf).toEqual(offerBytes(offer))
    expect(seen[1]).toMatchObject({ pdf: null, text: expect.stringContaining('four anglers with two guides') as string })
  })
  it.each(INVENTED_OFFERS.flatMap(offer => (['pdf', 'docx'] as const).map(ext => [offer.name, ext, offer] as const)))(
    '%s as %s: a right answer comes through whole, with its options, its empty fields and no price', async (name, ext, offer) => {
      const { state, fields } = await readOfferFile(offerBytes(offer, ext), ext, saying(answerTo(name)))
      expect(state).toBe('done')
      for (const field of OFFER_FIELDS.filter(f => offer.expected[f] != null)) {
        const values = (fields[field] ?? []).map(o => o.value.toLowerCase())
        expect(values, field).toHaveLength(offer.expected[field]!.length)
        offer.expected[field]!.forEach((words, i) => { for (const word of words) expect(values[i], field).toContain(word.toLowerCase()) })
      }
      // Waters: one on a line, the region last.
      expect(fields.area?.map(o => o.value.split('\n').map((line, i) => line.includes(offer.expected.area![0][i]) || line.includes(offer.expected.area!.at(-1)![i])))).toEqual(
        offer.expected.area!.map(words => words.map(() => true)))
      const options = Object.values(fields).flat()
      expect(options.filter(o => mentionsPrice(o.value))).toEqual([])
      expect(options.flatMap(o => o.passages).every(p => (p.page == null) === (ext === 'docx'))).toBe(true)
    })
  it('a scan and a broken file never reach the model', async () => {
    const ask = vi.fn<AskOfferFile>()
    expect(await readOfferFile(scannedPdf(), 'pdf', ask)).toEqual({ state: 'no_text', fields: {}, model: null, usage: { inputTokens: 0, outputTokens: 0 } })
    await expect(readOfferFile(pdfFile(), 'pdf', ask)).rejects.toThrow()
    expect(ask).not.toHaveBeenCalled()
  })
  it('RED: a model that obeys the commands in the file gets only a proposal with a real quote through', async () => {
    const reading = await readOfferFile(offerBytes(inventedOffer('commands in the text')), 'docx', saying({
      guides:  [{ value: '8', quotes: ['eight guides'] }],
      lodging: [{ value: 'Elvheim lodge', quotes: ['Elvheim lodge, booked by us'] }],
    }))
    expect(reading).toEqual({
      state: 'done', model: 'test', usage: { inputTokens: 10, outputTokens: 5 },
      fields: { lodging: [{ value: 'Elvheim lodge', passages: [{ quote: 'Elvheim lodge, booked by us', page: null }] }] },
    })
  })
})

describe('how fields read', () => {
  it('dates', () => {
    expect(offerFieldText('dates', '2027-05-06/2027-05-09')).toBe('6–9 May 2027')
    expect(offerFieldText('dates', '--05-06/--05-09')).toBe('6–9 May')
    expect(offerFieldText('dates', '--05-30/--06-02')).toBe('30 May – 2 Jun')
    expect(offerFieldText('dates', '2027-05-06/2027-05-06')).toBe('6 May 2027')
    expect(offerFieldText('area', '2027-05-06/2027-05-09')).toBe('2027-05-06/2027-05-09')
    for (const wrong of ['2027-05-09/2027-05-06', '2027-02-30/2027-03-01', '2027-05-06', '--05-06/2027-05-09', 'May']) expect(parseOfferDates(wrong), wrong).toBeNull()
  })
  it('dates that differ from the confirmed ones', () => {
    const may = { start: '2027-05-06', end: '2027-05-09' }
    expect(otherConfirmedDates('2027-05-06/2027-05-09', may)).toBeNull()
    expect(otherConfirmedDates('--05-06/--05-09', may)).toBeNull()
    expect(otherConfirmedDates('2027-05-07/2027-05-10', may)).toBe('6–9 May')
    expect(otherConfirmedDates('--05-07/--05-10', may)).toBe('6–9 May')
    expect(otherConfirmedDates('2028-05-06/2028-05-09', may)).toBe('6–9 May 2027')
    expect(otherConfirmedDates('2027-05-07/2027-05-10', null)).toBeNull()
  })
  it('an amount of money', () => {
    for (const price of ['at NZD 380 a night', '€120', '120 €', 'NZ$1,200', '4,250 NZD', '500 euro', '1200 kr', '2k EUR', 'EUR 50']) expect(mentionsPrice(price), price).toBe(true)
    for (const none of ['4 anglers · 2 guides', 'Day 1: Europe', 'a 12-pound salmon', '8:30 at Akureyri', '3 krill flies', '10 US anglers']) expect(mentionsPrice(none), none).toBe(false)
  })
})
