import { describe, it, expect } from 'vitest'
import { HubFieldsPayloadSchema, H1_MAX, SPECIES_MAX, hubConstraintMessage, type HubFieldsPayload } from './editor'

const valid = (over: Partial<HubFieldsPayload> = {}): HubFieldsPayload => ({
  h1: 'Norway Fly Fishing Trips',
  seasonMonths: [5, 6, 7, 8],
  peakMonths: [6, 7],
  species: ['Brown trout'],
  ...over,
})

const refused = (over: Partial<HubFieldsPayload>) => {
  const r = HubFieldsPayloadSchema.safeParse(valid(over))
  return r.success ? null : r.error.issues[0]
}

describe('HubFieldsPayloadSchema (FA-1.85; FA-7.14: name, season, species only)', () => {
  it('accepts a complete payload and trims text', () => {
    const r = HubFieldsPayloadSchema.safeParse(valid({ h1: '  Norway  ', species: [' Brown trout '] }))
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toEqual({ h1: 'Norway', seasonMonths: [5, 6, 7, 8], peakMonths: [6, 7], species: ['Brown trout'] })
  })

  it('refuses a blank or too long name', () => {
    expect(refused({ h1: '   ' })?.message).toBe('Name cannot be blank')
    expect(refused({ h1: 'x'.repeat(H1_MAX + 1) })?.path).toEqual(['h1'])
  })

  it('refuses best months outside the season, and a month listed twice', () => {
    expect(refused({ peakMonths: [9] })?.message).toMatch(/inside the season \(Sep are not\)/)
    expect(refused({ seasonMonths: [5, 5] })?.message).toMatch(/listed twice/)
    expect(refused({ seasonMonths: [13] })?.message).toBe('A month is 1–12')
  })

  it('refuses too many species and a species listed twice (case-insensitive)', () => {
    expect(refused({ species: Array.from({ length: SPECIES_MAX + 1 }, (_, i) => `Fish ${i}`) })?.message).toBe(`At most ${SPECIES_MAX} species`)
    expect(refused({ species: ['Brown trout', 'brown trout'] })?.message).toBe('A species is listed twice')
  })

  it('refuses any field the panel no longer edits (the page holds those since FA-7.14)', () => {
    const r = HubFieldsPayloadSchema.safeParse({ ...valid(), intro: 'x', faq: [] })
    expect(r.success).toBe(false)
  })
})

describe('hubConstraintMessage', () => {
  it('names the constraint in a sentence, and is null for anything else', () => {
    expect(hubConstraintMessage('violates check constraint "destination_hubs_peak_months_valid"')).toBe('The best months must be inside the season.')
    expect(hubConstraintMessage('something else')).toBeNull()
  })
})
