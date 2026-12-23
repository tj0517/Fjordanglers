/**
 * The fields FA keeps about a guide (FA-A.10) — pure, no I/O. The one list behind the guide screen
 * (FA-A.11), the AI that proposes values (FA-A.15) and the facts the agent may use (FA-A.19).
 *
 * `hard` fields are single facts; `descriptive` ones are free text with one confirmation for the
 * whole text. A field is a `choice` only where the allowed answers were agreed; everything else a
 * guide may answer in their own way is text or a list. Prices are not fields: they live in the
 * price list, and there is no "settlement model" or "net rate" (tj, 2026-12-17).
 *
 * The key is what the database stores (`guide_field_values.field_key`): never rename one without a
 * migration of the rows.
 */
import { COUNTRIES } from '../countries'
import { checkFactValue, type FactCheck, type FactField } from '../facts/field'

export type FieldGroup =
  | 'who' | 'cooperation' | 'contact' | 'agreement' | 'settlement' | 'scope'
  | 'licence' | 'pickup' | 'season' | 'description'

export type GuideField = { group: FieldGroup } & FactField

const hard = { kind: 'hard' } as const
const described = { group: 'description', kind: 'descriptive', type: 'text' } as const

export const GUIDE_FIELDS = {
  name:      { group: 'who', ...hard, type: 'text' },
  company:   { group: 'who', ...hard, type: 'text' },
  country:   { group: 'who', ...hard, type: 'choice', options: COUNTRIES },
  region:    { group: 'who', ...hard, type: 'text' },
  base:      { group: 'who', ...hard, type: 'text' },
  languages: { group: 'who', ...hard, type: 'list' },

  cooperation_status: { group: 'cooperation', ...hard, type: 'choice', options: ['active', 'backup', 'candidate', 'off_season', 'inactive'] },

  contact_channels:  { group: 'contact', ...hard, type: 'list' },
  preferred_channel: { group: 'contact', ...hard, type: 'text' },
  response_speed:    { group: 'contact', ...hard, type: 'text' },

  agreement_status:        { group: 'agreement', ...hard, type: 'choice', options: ['not_sent', 'sent', 'accepted'] },
  agreement_date:          { group: 'agreement', ...hard, type: 'date', precision: 'day' },
  agreement_channel:       { group: 'agreement', ...hard, type: 'text' },
  agreement_proof:         { group: 'agreement', ...hard, type: 'file' },
  agreement_party_name:    { group: 'agreement', ...hard, type: 'text' },
  agreement_party_address: { group: 'agreement', ...hard, type: 'text' },
  agreement_party_number:  { group: 'agreement', ...hard, type: 'text' },

  required_deposit:   { group: 'settlement', ...hard, type: 'text' },
  payment_methods:    { group: 'settlement', ...hard, type: 'list' },
  cancellation_rules: { group: 'settlement', ...hard, type: 'text' },

  included:     { group: 'scope', ...hard, type: 'list' },
  not_included: { group: 'scope', ...hard, type: 'list' },
  max_anglers:  { group: 'scope', ...hard, type: 'number' },

  licence_buyer:      { group: 'licence', ...hard, type: 'text' },
  licence_guide_help: { group: 'licence', ...hard, type: 'choice', options: ['yes', 'no'] },
  licence_price:      { group: 'licence', ...hard, type: 'text' },

  pickup_place: { group: 'pickup', ...hard, type: 'text' },
  pickup_range: { group: 'pickup', ...hard, type: 'text' },
  pickup_time:  { group: 'pickup', ...hard, type: 'text' },

  season_opens:  { group: 'season', ...hard, type: 'date', precision: 'month-day' },
  season_closes: { group: 'season', ...hard, type: 'date', precision: 'month-day' },
  season_best:   { group: 'season', ...hard, type: 'text' },

  waters:               described,
  species:              described,
  techniques_by_season: described,
  wading_or_boat:       described,
  difficulty:           described,
  beginners:            described,
  day_plan:             described,
  client_gear:          described,
  bad_weather_plan:     described,
  accommodation:        described,
  limitations:          described,
} as const satisfies Record<string, GuideField>

export type GuideFieldKey = keyof typeof GUIDE_FIELDS

export const GUIDE_FIELD_KEYS = Object.keys(GUIDE_FIELDS) as GuideFieldKey[]

/** What the guide screen shows and counts (FA-A.11): everything but files. The agreement proof (a file) has its own row on the card, chosen from the guide's files (FA-A.16); typing a path is refused. */
export const GUIDE_CARD_KEYS = GUIDE_FIELD_KEYS.filter(key => GUIDE_FIELDS[key].type !== 'file')

export function isGuideFieldKey(key: string): key is GuideFieldKey {
  return Object.hasOwn(GUIDE_FIELDS, key)
}

/** Is this a value the field can hold? Returns it tidied (`checkFactValue`). */
export function checkFieldValue(key: GuideFieldKey, value: unknown): FactCheck {
  return checkFactValue(key, GUIDE_FIELDS[key], value)
}
