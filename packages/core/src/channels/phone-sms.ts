/**
 * "SMS from my phone" (FA-A.46): the person presses send in Messages on their own phone or Mac, so no
 * provider and no country limit is involved — only a number the phone can dial. SERVER-ONLY.
 */
import { parsePhoneNumberFromString } from 'libphonenumber-js'

export type PhoneSmsOption = { ok: true; number: string } | { ok: false; reason: 'no_phone' | 'no_country_code'; text: string }

/**
 * A number counts only when it was saved with "+": without it the country would be a guess (tj, 2026-12-30).
 * "+44 (0)7911 123456" → "+447911123456".
 */
export function phoneSmsOption(saved: string | null | undefined): PhoneSmsOption {
  const raw = (saved ?? '').trim()
  if (raw === '') return { ok: false, reason: 'no_phone', text: 'The client has no phone number.' }
  const number = raw.startsWith('+') ? parsePhoneNumberFromString(raw) : undefined
  if (number == null || !number.isPossible()) {
    return { ok: false, reason: 'no_country_code', text: 'SMS from my phone needs a number saved with + and the country code. This one has to be corrected first.' }
  }
  return { ok: true, number: number.number }
}
