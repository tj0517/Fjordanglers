/** A guide field typed in as text (FA-A.11): the shared rule with this catalogue's fields. */
import { factValueFromText, type FactTextCheck } from '../facts/field'
import { GUIDE_FIELDS, type GuideFieldKey } from './fields'

export function fieldValueFromText(key: GuideFieldKey, text: string): FactTextCheck {
  return factValueFromText(key, GUIDE_FIELDS[key], text)
}
