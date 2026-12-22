// @vitest-environment jsdom
/**
 * Design pass 2, batch 8 — the site's form fields: a label over every field, the error under it,
 * our select list on a mouse (the native picker on a touch screen), pills for picks.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react'
import { useState } from 'react'
import { Field, PhoneInput, PillPick, SelectField, SmsConsentHint, TextInput, fieldCss, listPlace, phoneDescribedBy } from './fields'
import { NO_PHONE } from '@/lib/forms/phone'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function pointer(fine: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: fine)' ? fine : false, media: q, addEventListener() {}, removeEventListener() {} }))
}

function Select() {
  const [value, setValue] = useState('')
  return (
    <Field id="s" label="Travelling from">
      <SelectField id="s" value={value} onChange={setValue} options={[{ value: 'IS', label: 'Iceland' }, { value: 'NO', label: 'Norway' }]} />
    </Field>
  )
}

describe('form fields', () => {
  it('a label over the field; an error makes it invalid and is read with it', () => {
    render(<Field id="e" label="E-mail" required error="An address we can reply to."><TextInput id="e" invalid describedBy="e-error" /></Field>)
    const input = screen.getByLabelText(/E-mail/)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe('e-error')
    expect(document.getElementById('e-error')!.textContent).toBe('An address we can reply to.')
    expect(input.className).toContain(fieldCss.control)
  })

  it('select on a mouse: our list opens, a pick sets the value and closes it; Escape closes', () => {
    pointer(true)
    render(<Select />)
    const select = screen.getByLabelText('Travelling from') as HTMLSelectElement
    fireEvent.mouseDown(select)
    const list = screen.getByRole('listbox')
    fireEvent.click(within(list).getByRole('option', { name: 'Norway' }))
    expect(select.value).toBe('NO')
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.keyDown(select, { key: 'Enter' })
    expect(screen.getByRole('listbox')).toBeTruthy()
    expect(within(screen.getByRole('listbox')).getByRole('option', { name: 'Norway' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(select, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('the list is not cut by a box that clips (a grain section): it sits on <body>, fixed at the select', () => {
    pointer(true)
    render(<section style={{ overflow: 'hidden', height: 60 }} data-testid="clip"><Select /></section>)
    fireEvent.mouseDown(screen.getByLabelText('Travelling from'))
    const list = screen.getByRole('listbox')
    expect(screen.getByTestId('clip').contains(list)).toBe(false)
    expect(list.parentElement).toBe(document.body)
    // Still one control: a pick on the list sets the select.
    fireEvent.click(within(list).getByRole('option', { name: 'Iceland' }))
    expect((screen.getByLabelText('Travelling from') as HTMLSelectElement).value).toBe('IS')
  })

  it('the list opens below the select, or above it when the room below is short', () => {
    const select = { left: 40, width: 300, top: 300, bottom: 346 }
    expect(listPlace(select, 900)).toMatchObject({ up: false, top: 352, left: 40, width: 300, maxHeight: 280 })
    const low = { ...select, top: 760, bottom: 806 }
    expect(listPlace(low, 900)).toMatchObject({ up: true, bottom: 146, maxHeight: 280 })
  })

  it('red: select on a touch screen keeps the native picker — no list of ours', () => {
    pointer(false)
    render(<Select />)
    fireEvent.mouseDown(screen.getByLabelText('Travelling from'))
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('pills: a radio group; the picked one is drawn as picked', () => {
    const onChange = vi.fn()
    render(<PillPick name="d" label="Days" value="2-3" onChange={onChange} options={[{ value: '1', label: '1 day' }, { value: '2-3', label: '2–3 days' }]} />)
    expect(screen.getByRole('radiogroup', { name: 'Days' })).toBeTruthy()
    expect((screen.getByLabelText('2–3 days') as HTMLInputElement).checked).toBe(true)
    expect(screen.getByLabelText('2–3 days').closest('label')!.className).toContain(fieldCss.pillOn)
    fireEvent.click(screen.getByLabelText('1 day'))
    expect(onChange).toHaveBeenCalledWith('1')
  })
})

// FA-S.02 — the SMS consent line under the phone field (toll-free verification).
describe('SmsConsentHint', () => {
  it('says what the number is used for, how to stop, and links the privacy policy', () => {
    render(
      <Field id="p" label="Phone" hint={<SmsConsentHint />}>
        <PhoneInput id="p" answer={NO_PHONE} travellingFrom="" onAnswer={() => {}} describedBy={phoneDescribedBy('p', false)} />
      </Field>,
    )
    const hint = document.getElementById('p-hint')
    expect(hint?.textContent?.replace(/\s+/g, ' ')).toContain('By giving your phone number you agree to receive SMS from FjordAnglers about your inquiry. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.')
    expect(screen.getByRole('link', { name: 'Privacy policy' }).getAttribute('href')).toBe('/legal/privacy-policy')
    expect(screen.getByLabelText('Phone').getAttribute('aria-describedby')).toBe('p-hint')
  })
  it('the error is described too when there is one', () => {
    expect(phoneDescribedBy('p', true)).toBe('p-hint p-error')
  })
})
