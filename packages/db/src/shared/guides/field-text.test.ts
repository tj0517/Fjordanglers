import { expect, it } from 'vitest'
import { fieldValueFromText, fieldValueToText } from './field-text'
import { GUIDE_CARD_KEYS, type GuideFieldKey, type GuideFieldValue } from './fields'

it.each<[GuideFieldKey, string, GuideFieldValue]>([
  ['base', ' Taupō ', 'Taupō'],
  ['max_anglers', ' 3 ', 3],
  ['languages', 'English\n\n German \nEnglish', ['English', 'German']],
  ['season_opens', '11-01', '11-01'],
  ['cooperation_status', 'off_season', 'off_season'],
])('%s: %j is read as a value, and back', (key, text, value) => {
  expect(fieldValueFromText(key, text)).toEqual({ ok: true, value })
  expect(fieldValueFromText(key, fieldValueToText(value))).toEqual({ ok: true, value })
})

it.each<[GuideFieldKey, string, string]>([
  ['base', '  ', 'Enter a value.'],
  ['max_anglers', '2.5', 'whole number'],
  ['languages', '\n', 'at least one'],
  ['season_opens', '02-30', 'real date'],
  ['season_opens', '11-', 'real date'],
  ['country', 'Atlantis', 'options'],
  ['agreement_proof', 'x', 'Files'],
])('%s: %j is refused with a readable message', (key, text, message) => {
  expect(fieldValueFromText(key, text)).toMatchObject({ ok: false, message: expect.stringContaining(message) })
})

it('the card has 43 fields: everything but the agreement file', () => {
  expect(GUIDE_CARD_KEYS).toHaveLength(43)
  expect(GUIDE_CARD_KEYS).not.toContain('agreement_proof')
})
