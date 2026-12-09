// @vitest-environment jsdom
/**
 * Design pass 2, batch 8 — the site's form fields: a label over every field, the error under it,
 * our select list on a mouse (the native picker on a touch screen), pills for picks.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react'
import { useState } from 'react'
import { Field, PillPick, SelectField, TextInput, fieldCss } from './fields'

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
