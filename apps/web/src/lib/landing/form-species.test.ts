/**
 * Design pass 2, batch 10 — where "What would you like to catch?" takes its species from, and the
 * form texts' defaults.
 */
import { describe, it, expect } from 'vitest'
import { mergeSpecies, speciesNamesOf } from '@fa/db/shared/landing/form-species'
import { FORM_TEXT_DEFAULTS, formTexts, wadingOptions } from '@fa/db/shared/forms/form-texts'
import { toggleSpecies } from '@/components/forms/wading-species-fields'
import { wadingSpeciesLines } from '@fa/core/inquiries/brief'

describe('the species a form offers', () => {
  it('a species_cards section → its card names in the panel order; blanks and non-cards skipped', () => {
    expect(speciesNamesOf([{ name: 'Brown trout', text: 'x' }, { name: '  ' }, { text: 'no name' }, 'junk', { name: ' Arctic char ' }]))
      .toEqual(['Brown trout', 'Arctic char'])
    expect(speciesNamesOf(null)).toEqual([])
  })

  it('the hub: several pages\' lists as one — first occurrence wins, case ignored, at most 12', () => {
    expect(mergeSpecies([['Brown trout', 'Arctic char', 'Atlantic salmon', 'Sea trout'], ['Atlantic salmon', 'sea trout', 'Grayling']]))
      .toEqual(['Brown trout', 'Arctic char', 'Atlantic salmon', 'Sea trout', 'Grayling'])
    expect(mergeSpecies([Array.from({ length: 20 }, (_, i) => `Fish ${i}`)])).toHaveLength(12)
  })

  it('"No preference" and a species exclude each other', () => {
    const picked = toggleSpecies({ species: [], any: false }, 'Brown trout', true)
    expect(picked).toEqual({ species: ['Brown trout'], any: false })
    const any = toggleSpecies(picked, ' any', true)
    expect(any).toEqual({ species: [], any: true })
    expect(toggleSpecies(any, 'Arctic char', true)).toEqual({ species: ['Arctic char'], any: false })
  })
})

describe('form texts', () => {
  it('a stored text over the default; empty, blank, non-text and unknown keys → the default / ignored', () => {
    const t = formTexts({ wading_question: 'Wading?', wading_some: '   ', species_any: 3, stray: 'x' })
    expect(t.wading_question).toBe('Wading?')
    expect(t.wading_some).toBe(FORM_TEXT_DEFAULTS.wading_some)
    expect(t.species_any).toBe(FORM_TEXT_DEFAULTS.species_any)
    expect(t).not.toHaveProperty('stray')
    expect(formTexts([])).toEqual(FORM_TEXT_DEFAULTS)
  })

  it('the stored answer never depends on the texts: the levels stay easy / some / deep', () => {
    expect(wadingOptions(formTexts({ wading_easy: 'Close to the car' })).map(o => [o.value, o.label]))
      .toEqual([['easy', 'Close to the car'], ['some', FORM_TEXT_DEFAULTS.wading_some], ['deep', FORM_TEXT_DEFAULTS.wading_deep]])
  })

  it('FA reads the answers as fixed phrases', () => {
    expect(wadingSpeciesLines({ wading: 'some', wading_note: ' bad knee ', species: ['Brown trout', 'Arctic char'] }))
      .toEqual(['Wading: some wading fine', 'Guide should know: bad knee', 'Species: Brown trout, Arctic char'])
    expect(wadingSpeciesLines({ species_any: true })).toEqual(['Species: no preference'])
    expect(wadingSpeciesLines({})).toEqual([])
  })
})
