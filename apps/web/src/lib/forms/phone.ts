/**
 * The phone answer of the inquiry forms (FA-7.21): what a form keeps, which country the field shows and
 * what goes to the API. The field itself — the flag, the country list, the formatting — is
 * components/forms/phone-field.tsx. It carries the numbering rules of every country (about 50 KB gzip),
 * so it is loaded when a form needs it; until then, and if it never arrives, the field is a plain one
 * and only the length is checked. A form never waits for it.
 */

import { useSyncExternalStore } from 'react'

export type PhoneAnswer = {
  /** E.164 ("+48600100200", also while it is being typed); as typed while the field is still the plain one. */
  phone: string
  /** The country shown at the phone, ISO alpha-2; '' until the field has said. */
  phoneCountry: string
  /** Picked by hand from the list: nothing changes it then. */
  phoneCountryPicked: boolean
}

export const NO_PHONE: PhoneAnswer = { phone: '', phoneCountry: '', phoneCountryPicked: false }

/** 'ZZ' is "somewhere else" — not a country. */
const known = (country: string): string | null => (country === '' || country === 'ZZ' ? null : country)

/** The country of the phone: the number's own once there is a number or a pick, else "Travelling from", else US. */
export function phoneCountryOf(answer: PhoneAnswer, travellingFrom: string): string {
  if (answer.phoneCountry !== '' && (answer.phoneCountryPicked || answer.phone !== '')) return answer.phoneCountry
  return known(travellingFrom) ?? 'US'
}

/** The two phone fields of `POST /api/inquiries`. A number from the plain field goes as typed, with "Travelling from". */
export function phoneFields(answer: PhoneAnswer, travellingFrom: string): { angler_phone: string | null; angler_phone_country: string | null } {
  const phone = answer.phone.trim()
  return {
    angler_phone: phone === '' ? null : phone,
    angler_phone_country: phone.startsWith('+') ? phoneCountryOf(answer, travellingFrom) : known(travellingFrom),
  }
}

type PhoneFieldModule = typeof import('@/components/forms/phone-field')

let loaded: PhoneFieldModule | null = null
let pending: Promise<void> | null = null
const listeners = new Set<() => void>()

/** Fetches the field once. A failed download is forgotten, so the next focus tries again. */
export function loadPhoneField(): Promise<void> {
  pending ??= import('@/components/forms/phone-field').then(
    fetched => { loaded = fetched; for (const tell of listeners) tell() },
    () => { pending = null },
  )
  return pending
}

function subscribe(tell: () => void): () => void {
  listeners.add(tell)
  return () => { listeners.delete(tell) }
}

/** The loaded field, or null while the plain one stands in (always on the server). */
export function usePhoneField(): PhoneFieldModule | null {
  return useSyncExternalStore(subscribe, () => loaded, () => null)
}

/** The fewest digits a phone number can have and still be one (with or without a country code). */
const MIN_PHONE_DIGITS = 7

/**
 * The phone rule of every inquiry form: optional (tj 2026-12-23), but what is typed has to be a number
 * that can exist in its country. The error, or undefined when the field is empty or the number passes.
 */
export function phoneError(phone: string): string | undefined {
  if (phone.trim() === '') return undefined
  const passes = loaded != null ? loaded.isValidPhoneNumber(phone) : phone.replace(/\D/g, '').length >= MIN_PHONE_DIGITS
  return passes ? undefined : 'Check the number: it looks too short or has a digit wrong.'
}
