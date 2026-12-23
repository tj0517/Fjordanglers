'use client'

/**
 * The phone field with a country (FA-7.21): a flag, its dialling code and an arrow over a real <select>
 * (a phone opens its own list), then the number, formatted while it is typed. Built on
 * react-phone-number-input, drawn with fields.module.css. Loaded on demand: lib/forms/phone.ts.
 *
 * The country picker is ours, so the library's own flag component — which loads images from a foreign
 * host — is never drawn. Flags are our files (public/flags), one request for the flag being shown.
 */

import { useEffect, useRef, type ChangeEvent, type InputHTMLAttributes, type Ref } from 'react'
import Image from 'next/image'
import { ChevronDown } from 'lucide-react'
import PhoneInputWithCountry, { getCountries, getCountryCallingCode, isSupportedCountry, isValidPhoneNumber, parsePhoneNumber, type Country } from 'react-phone-number-input'
import { phoneCountryOf, type PhoneAnswer } from '@/lib/forms/phone'
import css from './fields.module.css'

export { isValidPhoneNumber }

const DEFAULT_COUNTRY = 'US' satisfies Country

/** "00" is how many people type "+"; the library does not know it. */
const plusFor00 = (typed: string): string => typed.replace(/^\s*00/, '+')

/**
 * A number the library takes: E.164. One typed into the plain field, or kept from before, is read in
 * `country`. Digits that make no number stay too: an empty field passes, so they must not vanish.
 */
function asE164(phone: string, country: Country): string {
  if (phone === '' || /^\+\d+$/.test(phone)) return phone
  const typed = plusFor00(phone)
  const digits = typed.replace(/\D/g, '')
  if (digits === '') return ''
  return parsePhoneNumber(typed, country)?.number ?? `+${typed.trim().startsWith('+') ? '' : getCountryCallingCode(country)}${digits}`
}

/** Of the countries that share a dialling code, the one a bare "+44" shows. The other shared codes: the first of the list. */
const MAIN_OF_SHARED_CODE: readonly Country[] = ['US', 'RU', 'IT', 'GB', 'NO', 'AU', 'MA', 'FI', 'GP', 'CW', 'RE']

const hasCodeOf = (phone: string, country: Country): boolean => phone.startsWith(`+${getCountryCallingCode(country)}`)

/**
 * The country to show for a number (E.164, perhaps not whole yet). The library's own answer waits for the
 * whole number ("+44…" keeps the US flag until the last digit) and gives a neighbour's flag over a hand
 * pick (07911 is Guernsey's), so: a pick holds for every number with its dialling code; else the number's
 * own country; else the country already shown when the code is still its own; else the code's main country.
 */
function countryOfNumber(phone: string, shown: Country, picked: boolean): Country {
  if (picked && hasCodeOf(phone, shown)) return shown
  const own = parsePhoneNumber(phone)?.country
  if (own != null) return own
  if (hasCodeOf(phone, shown)) return shown
  return [...MAIN_OF_SHARED_CODE, ...getCountries()].find(country => hasCodeOf(phone, country)) ?? shown
}

/** What of a typed text is the number: digits and "+". */
const dialled = (text: string): string => text.replace(/[^\d+]/g, '')

/**
 * The library's <input>, with two things done before the library reads it: a leading "00" becomes "+", and
 * a key that adds no digit (the space in "+48 600…") is left out — the library takes it for a Backspace and
 * erases the number.
 */
function NumberInput({ onChange, value = '', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value?: string; ref?: Ref<HTMLInputElement> }) {
  return (
    <input
      {...props}
      value={value}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        const typed = event.target.value
        if (typed.length > value.length && dialled(typed) === dialled(value)) return
        if (plusFor00(typed) !== typed) event.target.value = plusFor00(typed)
        onChange?.(event)
      }}
    />
  )
}

type CountryPickProps = {
  name?: string
  /** The country to show: countryOfNumber, not the library's `value`. */
  shown: Country
  options: { value?: Country; label: string }[]
  onChange: (country?: Country) => void
  onPick: (country: Country) => void
  onFocus?: InputHTMLAttributes<HTMLSelectElement>['onFocus']
  onBlur?: InputHTMLAttributes<HTMLSelectElement>['onBlur']
  disabled?: boolean
}

function CountryPick({ name, shown, options, onChange, onPick, onFocus, onBlur, disabled }: CountryPickProps) {
  return (
    <span className={css.phoneCountry}>
      <Image src={`/flags/${shown}.svg`} alt="" width={24} height={16} unoptimized className={css.phoneFlag} />
      <span aria-hidden="true">+{getCountryCallingCode(shown)}</span>
      <ChevronDown aria-hidden="true" size={16} strokeWidth={2.4} />
      <select
        name={name}
        aria-label="Country of the phone number"
        autoComplete="tel-country-code"
        className={css.phoneSelect}
        value={shown}
        disabled={disabled}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={event => {
          const picked = options.find(option => option.value === event.target.value)?.value
          if (picked == null) return
          onPick(picked)
          onChange(picked)
        }}
      >
        {options.map(option => (option.value == null ? null : (
          <option key={option.value} value={option.value}>{option.label} (+{getCountryCallingCode(option.value)})</option>
        )))}
      </select>
    </span>
  )
}

export function PhoneField({ answer, travellingFrom, onAnswer, onEdit, takeFocus, ...input }: {
  answer: PhoneAnswer
  travellingFrom: string
  onAnswer: (patch: Partial<PhoneAnswer>) => void
  onEdit?: () => void
  /** The plain field had the focus when this one replaced it. */
  takeFocus: boolean
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const wanted = phoneCountryOf(answer, travellingFrom)
  const country = isSupportedCountry(wanted) ? wanted : DEFAULT_COUNTRY
  const value = asE164(answer.phone, country)
  const inputRef = useRef<HTMLInputElement>(null)
  // Read by the library's callbacks: a pick reports the country first and the number after it.
  const now = useRef({ country, picked: answer.phoneCountryPicked })

  const report = (phone: string) => {
    if (phone !== '') now.current.country = countryOfNumber(phone, now.current.country, now.current.picked)
    onAnswer({ phone, phoneCountry: now.current.country })
  }

  useEffect(() => { if (takeFocus) inputRef.current?.focus({ preventScroll: true }) }, [takeFocus])
  useEffect(() => {
    now.current = { country, picked: answer.phoneCountryPicked }
    // A number that was not E.164 yet: the form gets the one that is shown.
    if (value !== answer.phone) report(value)
  })

  return (
    <PhoneInputWithCountry
      {...input}
      ref={(element: unknown) => { inputRef.current = element instanceof HTMLInputElement ? element : null }}
      className={css.phone}
      numberInputProps={{ className: css.phoneNumber }}
      inputComponent={NumberInput}
      countrySelectComponent={CountryPick}
      countrySelectProps={{
        shown: country,
        onPick: (picked: Country) => {
          now.current = { country: picked, picked: true }
          onAnswer({ phoneCountry: picked, phoneCountryPicked: true })
          onEdit?.()
        },
      }}
      defaultCountry={country}
      addInternationalOption={false}
      initialValueFormat="national"
      value={value === '' ? undefined : value}
      onChange={next => { report(next ?? ''); onEdit?.() }}
    />
  )
}
