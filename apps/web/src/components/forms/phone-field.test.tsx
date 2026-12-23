// @vitest-environment jsdom
/**
 * FA-7.21 — the phone field with a country: what is typed or pasted → the number the form sends, and
 * which country the field shows. First the plain field that stands in until the real one is loaded.
 */
import { useState } from 'react'
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { NO_PHONE, loadPhoneField, phoneError, phoneFields, type PhoneAnswer } from '@/lib/forms/phone'
import { PhoneInput } from './fields'

function Form({ from = '', start = {}, onEdit }: { from?: string; start?: Partial<PhoneAnswer>; onEdit?: () => void }) {
  const [phone, setPhone] = useState<PhoneAnswer>({ ...NO_PHONE, ...start })
  const [travellingFrom, setTravellingFrom] = useState(from)
  const [shown, setShown] = useState(true)
  return (
    <>
      <label htmlFor="p">Phone</label>
      <output>{JSON.stringify({ phone, sent: phoneFields(phone, travellingFrom) })}</output>
      {shown && <PhoneInput id="p" answer={phone} travellingFrom={travellingFrom} onAnswer={patch => setPhone(p => ({ ...p, ...patch }))} onEdit={onEdit} />}
      <input aria-label="Travelling from" value={travellingFrom} onChange={event => setTravellingFrom(event.target.value)} />
      <button type="button" onClick={() => setShown(on => !on)}>Leave or return</button>
    </>
  )
}
const state = () => JSON.parse(document.querySelector('output')!.textContent!) as { phone: PhoneAnswer; sent: ReturnType<typeof phoneFields> }
const number = () => screen.getByLabelText('Phone') as HTMLInputElement
const country = () => screen.getByLabelText('Country of the phone number') as HTMLSelectElement
const flag = () => document.querySelector('img')!.getAttribute('src')
const enter = (value: string) => fireEvent.change(number(), { target: { value } })
/** Key by key, as a person types: each key lands on what the field shows. */
const type = (value: string) => { for (const key of value) enter(number().value + key) }
const travel = (value: string) => fireEvent.change(screen.getByLabelText('Travelling from'), { target: { value } })
const pick = (value: string) => fireEvent.change(country(), { target: { value } })
const leaveAndReturn = () => { for (let i = 0; i < 2; i++) fireEvent.click(screen.getByText('Leave or return')) }

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('before the field is loaded', () => {
  it('a plain field takes the number, checks only its length and sends it as typed; loading keeps the number and the focus', async () => {
    // Off screen: nothing is fetched until the field is needed.
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
    const onEdit = vi.fn()
    render(<Form from="PL" onEdit={onEdit} />)
    expect(screen.queryByLabelText('Country of the phone number')).toBeNull()
    enter('600 100 200')
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(state().sent).toEqual({ angler_phone: '600 100 200', angler_phone_country: 'PL' })
    expect(phoneError('')).toBeUndefined()
    expect(phoneError('abc')).toBe('Check the number: it looks too short or has a digit wrong.')
    expect(phoneError('94187')).toBe('Check the number: it looks too short or has a digit wrong.')
    expect(phoneError('600 100 200')).toBeUndefined()

    await act(async () => { number().focus(); await loadPhoneField() })
    expect(country().value).toBe('PL')
    expect(document.activeElement).toBe(number())
    expect(state().sent).toEqual({ angler_phone: '+48600100200', angler_phone_country: 'PL' })
    // The field only rewrote the number: that is no edit, so it must not clear an error.
    expect(onEdit).toHaveBeenCalledTimes(1)
  })
})

describe('the loaded field', () => {
  beforeAll(() => loadPhoneField())

  it.each([
    ['US', '', '9418754191', '+19418754191', 'US'],
    ['PL', 'PL', '600100200', '+48600100200', 'PL'],
    ['US, an international number', '', '+48 600 100 200', '+48600100200', 'PL'],
    ['US, an international number with 00', '', '0048600100200', '+48600100200', 'PL'],
    ['US, 00 with spaces', '', '00 48 600 100 200', '+48600100200', 'PL'],
    ['GB, with its leading 0', 'GB', '07400123456', '+447400123456', 'GB'],
    // 07911 is Guernsey's: the library shows its flag once the number is whole; the number is the same.
    ['GB, a Guernsey number', 'GB', '07911123456', '+447911123456', 'GG'],
    ['US, written with its own marks', '', '(941) 875-4191', '+19418754191', 'US'],
  ])('%s: pasted or typed, the number goes out whole with the right country', (_, from, input, e164, iso) => {
    for (const how of [enter, type]) {
      render(<Form from={from} />)
      how(input)
      expect(state().sent).toEqual({ angler_phone: e164, angler_phone_country: iso })
      expect(country().value).toBe(iso)
      expect(flag()).toBe(`/flags/${iso}.svg`)
      expect(phoneError(state().phone.phone)).toBeUndefined()
      cleanup()
    }
  })

  it('formats while typing', () => {
    render(<Form />)
    type('9418754191')
    expect(number().value).toBe('(941) 875-4191')
  })

  it('RED: 94187 with US is a wrong number; the field emptied again passes', () => {
    render(<Form />)
    expect(phoneError(state().phone.phone)).toBeUndefined()
    type('94187')
    expect(phoneError(state().phone.phone)).toBe('Check the number: it looks too short or has a digit wrong.')
    enter('')
    expect(phoneError(state().phone.phone)).toBeUndefined()
    expect(state().sent).toEqual({ angler_phone: null, angler_phone_country: null })
  })

  it('the country: US at first, then "Travelling from"; "somewhere else" is no answer', () => {
    render(<Form />)
    expect(country().value).toBe('US')
    travel('PL')
    expect(country().value).toBe('PL')
    travel('ZZ')
    expect(country().value).toBe('US')
  })

  it('a number typed before "Travelling from" changes stays, and so does its country', () => {
    render(<Form />)
    type('9418754191')
    travel('PL')
    expect(country().value).toBe('US')
    expect(state().sent).toEqual({ angler_phone: '+19418754191', angler_phone_country: 'US' })
  })

  it('a country picked by hand stays: with no number, after leaving the step, and after the number is erased', () => {
    render(<Form />)
    pick('SE')
    travel('PL')
    expect(country().value).toBe('SE')
    leaveAndReturn()
    expect(country().value).toBe('SE')
    type('0701234567')
    expect(state().sent).toEqual({ angler_phone: '+46701234567', angler_phone_country: 'SE' })
    leaveAndReturn()
    enter('')
    travel('DE')
    expect(country().value).toBe('SE')
  })

  it('a country picked by hand stays for a number of a neighbour with the same code (07911 is Guernsey\'s)', () => {
    render(<Form />)
    pick('GB')
    type('07911123456')
    expect(state().sent).toEqual({ angler_phone: '+447911123456', angler_phone_country: 'GB' })
  })

  it.each([['+44', 'GB'], ['0044', 'GB'], ['+7', 'RU'], ['+358', 'FI'], ['+1', 'US'], ['+354', 'IS']])('the flag switches as soon as the code is there: %s → %s', (code, iso) => {
    render(<Form from="PL" />)
    type(code)
    expect(country().value).toBe(iso)
  })

  it('an international number switches a picked country too: it says its own', () => {
    render(<Form />)
    pick('SE')
    enter('+48 600 100 200')
    expect(state().sent).toEqual({ angler_phone: '+48600100200', angler_phone_country: 'PL' })
  })

  it('a pick after the number reads the same digits in the new country', () => {
    render(<Form />)
    type('600100200')
    pick('PL')
    expect(state().sent).toEqual({ angler_phone: '+48600100200', angler_phone_country: 'PL' })
  })

  it('without a pick, an erased number frees the country again', () => {
    render(<Form />)
    enter('+48 600 100 200')
    enter('')
    travel('DE')
    expect(country().value).toBe('DE')
  })

  it.each([
    ['without a "+"', '600 100 200'], ['with "00"', '0048 600 100 200'], ['with spaces', '+48 600 100 200'],
  ])('a number kept from before, %s, is read in the angler\'s country', (_, phone) => {
    render(<Form from="PL" start={{ phone }} />)
    expect(state().sent).toEqual({ angler_phone: '+48600100200', angler_phone_country: 'PL' })
    expect(country().value).toBe('PL')
  })

  it.each(['1', '94187', '12345678901234567890', '+999999'])('RED: kept from before, %j breaks nothing, stays in the field and does not pass', phone => {
    const onEdit = vi.fn()
    render(<Form start={{ phone }} onEdit={onEdit} />)
    expect(number().value.replace(/\D/g, '')).toContain(phone.replace(/\D/g, ''))
    expect(phoneError(state().phone.phone)).toBeDefined()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it.each(['abc', '+'])('kept from before, %j has no digit: the field is empty and passes', phone => {
    render(<Form start={{ phone }} />)
    expect(number().value).toBe('')
    expect(state().sent.angler_phone).toBeNull()
    expect(phoneError(state().phone.phone)).toBeUndefined()
  })

  it('typing, erasing and picking a country are edits; "Travelling from" is not', () => {
    const onEdit = vi.fn()
    render(<Form onEdit={onEdit} />)
    travel('PL')
    expect(onEdit).not.toHaveBeenCalled()
    enter('6')
    expect(onEdit).toHaveBeenCalledTimes(1)
    enter('')
    expect(onEdit).toHaveBeenCalledTimes(2)
    pick('SE')
    expect(onEdit.mock.calls.length).toBeGreaterThan(2)
  })

  it('no flag comes from another site', () => {
    render(<Form />)
    for (const iso of ['PL', 'NZ', 'IS']) { pick(iso); expect(flag()).toBe(`/flags/${iso}.svg`) }
    expect(document.body.innerHTML).not.toContain('purecatamphetamine')
  })
})
