import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EMAIL_TEMPLATES, EMAIL_TEMPLATE_INFO, EMAIL_TEMPLATE_KEYS, checkEmailTemplateForm, emailTemplateFormOf, emailTemplateTextsOfRow,
  isEmailTemplateKey, joinBody, splitBody,
} from './templates'
import { EMAIL_VARIABLES, variableProblem } from './variables'

const KEY = 'inquiry_received_angler'
const form = (key: (typeof EMAIL_TEMPLATE_KEYS)[number] = KEY) => emailTemplateFormOf(DEFAULT_EMAIL_TEMPLATES[key])

describe('the four editable mails', () => {
  it('are exactly these, and nothing else is a key', () => {
    expect(EMAIL_TEMPLATE_KEYS).toEqual(['inquiry_received_angler', 'deposit_link_angler', 'deposit_confirmed_angler', 'after_trip_message'])
    expect(isEmailTemplateKey('password_reset')).toBe(false)
    expect(isEmailTemplateKey('__proto__')).toBe(false)
    expect(isEmailTemplateKey(null)).toBe(false)
  })

  it.each(EMAIL_TEMPLATE_KEYS)('%s: the copy in code passes its own check and comes back unchanged', key => {
    const checked = checkEmailTemplateForm(key, form(key))
    expect(checked).toEqual({ ok: true, texts: DEFAULT_EMAIL_TEMPLATES[key] })
  })

  it.each(EMAIL_TEMPLATE_KEYS)('%s: every variable in its copy is one the panel lists for it', key => {
    const all = JSON.stringify(DEFAULT_EMAIL_TEMPLATES[key])
    const used = [...all.matchAll(/\{([A-Za-z]+)\}/g)].map(m => m[1])
    expect(used.length).toBeGreaterThan(0)
    for (const name of used) expect(EMAIL_TEMPLATE_INFO[key].variables, `{${name}}`).toContain(name)
  })
})

describe('checkEmailTemplateForm', () => {
  it('RED: an unknown variable is refused, at its field, and names the known ones', () => {
    const checked = checkEmailTemplateForm(KEY, { ...form(), intro: 'Hello {foo}, thanks.' })
    expect(checked.ok).toBe(false)
    if (checked.ok) return
    expect(checked.errors.intro).toBe(`Unknown variable {foo}. The variables are ${EMAIL_VARIABLES.map(v => `{${v}}`).join(', ')}.`)
  })

  it.each([
    ['in the subject', { subject: 'Your {trip}' }, 'subject'],
    ['in a step', { steps: { ...form().steps!, items: form().steps!.items.map((s, i) => (i === 1 ? { ...s, text: 'By {when}' } : s)) } }, 'steps.items.1.text'],
    ['in the signature', { signature: '{Tymon}' }, 'signature'],
    ['a different case', { heading: 'Thanks, {firstname}' }, 'heading'],
    ['a stray bracket', { heading: 'Thanks }' }, 'heading'],
    ['nested brackets', { heading: 'Thanks {{firstName}}' }, 'heading'],
  ])('RED: refused %s', (_name, patch, field) => {
    const checked = checkEmailTemplateForm(KEY, { ...form(), ...patch })
    expect(checked.ok ? null : Object.keys(checked.errors)).toEqual([field])
  })

  it('RED: a one-line field cannot carry a line break (it becomes a mail header)', () => {
    const checked = checkEmailTemplateForm(KEY, { ...form(), subject: 'Thanks\nBcc: someone@elsewhere.test' })
    expect(checked.ok ? null : checked.errors.subject).toBe('Subject must be one line')
  })

  it('RED: blank where a text is needed, too long, a missing or an extra field', () => {
    const errors = (patch: object) => { const c = checkEmailTemplateForm(KEY, { ...form(), ...patch }); return c.ok ? {} : c.errors }
    expect(errors({ subject: ' ' }).subject).toBe('Subject cannot be blank')
    expect(errors({ intro: '' }).intro).toBe('Text above the card cannot be blank')
    expect(errors({ subject: 'x'.repeat(201) }).subject).toContain('too long')
    expect(errors({ intro: 'Above\n---\nBelow' }).intro).toContain('“---” is not allowed')
    expect(Object.keys(errors({ html: '<b>x</b>' }))).toEqual(['form'])
    const { heading: _heading, ...without } = form()
    expect(checkEmailTemplateForm(KEY, without).ok).toBe(false)
    expect(checkEmailTemplateForm(KEY, null).ok).toBe(false)
    expect(checkEmailTemplateForm(KEY, 'text').ok).toBe(false)
  })

  it('RED: the blocks of a mail are fixed — steps and the button can be neither added nor removed', () => {
    const err = (key: (typeof EMAIL_TEMPLATE_KEYS)[number], patch: object) => { const c = checkEmailTemplateForm(key, { ...form(key), ...patch }); return c.ok ? {} : c.errors }
    expect(err('inquiry_received_angler', { steps: null }).steps).toBe('This e-mail has steps — they cannot be removed')
    expect(err('deposit_link_angler', { steps: form().steps }).steps).toBe('This e-mail has no steps')
    expect(err('deposit_link_angler', { ctaLabel: null }).ctaLabel).toBe('This e-mail has a button — its label cannot be removed')
    expect(err('inquiry_received_angler', { ctaLabel: 'Pay' }).ctaLabel).toBe('This e-mail has no button')
    const twoSteps = { ...form().steps!, items: form().steps!.items.slice(0, 2) }
    expect(Object.keys(err('inquiry_received_angler', { steps: twoSteps }))).toEqual(['steps.items'])
  })

  it('trims, and keeps text that only looks like markup as text', () => {
    const checked = checkEmailTemplateForm(KEY, { ...form(), heading: '  <b>Thanks</b>, {firstName}  ', intro: 'One\r\n\r\nTwo  ' })
    expect(checked.ok && checked.texts.heading).toBe('<b>Thanks</b>, {firstName}')
    expect(checked.ok && splitBody(checked.texts.body).intro).toBe('One\n\nTwo')
  })
})

describe('the body: above the card and at the end', () => {
  it('splits at a line with only ---, and joins back', () => {
    expect(splitBody('Above\n\n---\n\nBelow')).toEqual({ intro: 'Above', outro: 'Below' })
    expect(splitBody('Only above')).toEqual({ intro: 'Only above', outro: '' })
    expect(splitBody('A --- B')).toEqual({ intro: 'A --- B', outro: '' })
    expect(splitBody(joinBody('Above', 'Below'))).toEqual({ intro: 'Above', outro: 'Below' })
    expect(joinBody('Above', '')).toBe('Above')
    for (const key of EMAIL_TEMPLATE_KEYS) {
      const { intro, outro } = splitBody(DEFAULT_EMAIL_TEMPLATES[key].body)
      expect(joinBody(intro, outro)).toBe(DEFAULT_EMAIL_TEMPLATES[key].body)
    }
  })
})

describe('a stored row', () => {
  const row = { key: KEY, subject: 'S', preheader: '', eyebrow: '', heading: 'H', body: 'B', steps: null, cta_label: null, signature: '' }

  it('reads as texts; a row without subject, heading or body reads as none, so the copy in code goes out', () => {
    expect(emailTemplateTextsOfRow(row)).toMatchObject({ subject: 'S', heading: 'H', body: 'B', steps: null, ctaLabel: null })
    expect(emailTemplateTextsOfRow({ ...row, subject: '  ' })).toBeNull()
    expect(emailTemplateTextsOfRow({ ...row, heading: null })).toBeNull()
    // Broken steps are left out, the rest of the row is still used.
    expect(emailTemplateTextsOfRow({ ...row, steps: { items: 'nope' } })).toMatchObject({ subject: 'S', steps: null })
    expect(emailTemplateTextsOfRow({ ...row, steps: [1, 2, 3] })).toMatchObject({ steps: null })
  })

  it('a row written past the panel with an unknown variable is still a problem the check names', () => {
    expect(variableProblem('Hi {foo}')).toContain('Unknown variable {foo}')
    expect(variableProblem('Hi {firstName}')).toBeNull()
  })
})
