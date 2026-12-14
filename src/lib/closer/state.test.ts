/**
 * FA-S.01 — the "missing for an offer" checklist, and the core's channel boundary.
 */

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildState, extractedFromForm, missingForOffer, stayNeeded, threadFacts, type CloserInquiry, type CloserMessage } from './state'

const base: CloserInquiry = {
  id: 'i1', firstName: 'Anna', tripCountry: 'Iceland', tripLength: '1', pageTitle: null, pageSlug: null,
  brief: null, formText: null, requestedDates: [], partySize: null, phone: null,
  createdAt: new Date('2026-12-10T10:00:00Z'), status: 'new',
}

describe('day trip checklist: exact date, anglers, where they stay (pickup countries) — no price item', () => {
  it('nothing known → all three, in that order (Iceland needs a stay); the price is never on the list', () => {
    expect(missingForOffer(base, extractedFromForm(base))).toEqual(['exact_date', 'anglers', 'stay'])
  })

  it('a month is not a date', () => {
    const i = { ...base, brief: { dates_mode: 'flexible', flex_month: '2027-05', days: 1, anglers: 2, non_anglers: 0 } }
    expect(missingForOffer(i, extractedFromForm(i))).toEqual(['exact_date', 'stay'])
  })

  it('the form answers date and anglers → only the stay is left', () => {
    const i = { ...base, brief: { dates_mode: 'exact', date_from: '2027-05-12', days: 1, anglers: 2, non_anglers: 0 } }
    expect(missingForOffer(i, extractedFromForm(i))).toEqual(['stay'])
  })

  it('North Island NZ never asks where they stay; South Island does', () => {
    expect(stayNeeded({ tripCountry: 'New Zealand', pageTitle: 'Taupō trout day', pageSlug: null })).toBe(false)
    expect(stayNeeded({ tripCountry: 'New Zealand', pageTitle: 'South Island brown trout', pageSlug: null })).toBe(true)
    expect(stayNeeded({ tripCountry: 'Norway', pageTitle: null, pageSlug: null })).toBe(false)
  })

  it('v1 forms: requested dates and party size count', () => {
    const i = { ...base, tripCountry: 'Norway', requestedDates: ['2027-06-03'], partySize: 3 }
    expect(missingForOffer(i, extractedFromForm(i))).toEqual([])
  })
})

describe('multi-day checklist: month or dates, days, anglers, main target', () => {
  const multi = { ...base, tripLength: '4-7' }
  it('nothing known → all four', () => {
    expect(missingForOffer(multi, extractedFromForm(multi))).toEqual(['month_or_dates', 'days', 'anglers', 'target'])
  })
  it('a brief with month, days, anglers and species is complete', () => {
    const i = { ...multi, brief: { dates_mode: 'flexible', flex_month: '2027-09', days: 5, anglers: 2, non_anglers: 0, species: ['Sea trout'] } }
    expect(missingForOffer(i, extractedFromForm(i))).toEqual([])
  })
  it('what the model extracted fills the checklist; null never erases', () => {
    const s = buildState({ inquiry: multi, messages: [], extracted: { month: '2027-09', days: 4, anglers: 2, target: null } })
    expect(s.missing).toEqual(['target'])
    expect(s.kind).toBe('multi')
  })
  it('days extracted as 1 turns a multi-day inquiry into a day trip', () => {
    const s = buildState({ inquiry: multi, messages: [], extracted: { days: 1 } })
    expect(s.kind).toBe('day')
  })
})

describe('threadFacts', () => {
  const m = (author: 'client' | 'bot' | 'human' | 'agent', iso: string) => ({ author, channel: 'sms', body: '', at: new Date(iso) })
  it('counts bot messages since the client last wrote', () => {
    const f = threadFacts([m('bot', '2026-12-10T10:00:00Z'), m('client', '2026-12-10T11:00:00Z'), m('bot', '2026-12-10T11:01:00Z'), m('bot', '2026-12-11T11:01:00Z')])
    expect(f.botSinceLastClient).toBe(2)
    expect(f.clientWaiting).toBe(false)
  })
  it('the e-mail agent is not a human taking over; a person is', () => {
    expect(threadFacts([m('agent', '2026-12-10T10:00:00Z')]).humanHasWritten).toBe(false)
    expect(threadFacts([m('human', '2026-12-10T10:00:00Z')]).humanHasWritten).toBe(true)
  })
})

describe('the core is channel-agnostic', () => {
  it('src/lib/closer imports nothing from src/lib/channels except types', () => {
    const dir = __dirname
    const offending: string[] = []
    for (const file of readdirSync(dir).filter(f => f.endsWith('.ts'))) {
      const text = readFileSync(join(dir, file), 'utf-8')
      for (const line of text.split('\n')) {
        if (/from\s+['"](@\/lib\/channels|\.\.\/channels)/.test(line) && !/^\s*import\s+type\b/.test(line)) {
          offending.push(`${file}: ${line.trim()}`)
        }
      }
    }
    expect(offending).toEqual([])
  })
})

describe('a choice the client leaves to us is settled: the guide decides (tj 2026-12-13)', () => {
  const chuck = { ...base, tripLength: '2-3', brief: { dates_mode: 'flexible', flex_month: '2027-08', days: 2, anglers: 1, non_anglers: 1 } }
  const t = (min: number) => new Date(Date.UTC(2026, 11, 8, 2, min))
  const asked = (body: string): CloserMessage[] => [
    { author: 'bot', channel: 'sms', body: 'Brown trout or salmon?', at: t(15) },
    { author: 'client', channel: 'sms', body, at: t(30) },
  ]

  it.each([
    'The choice of brown trout vs salmon might depend on what part of Iceland she wants to see more.',
    'Not sure, you decide.',
    'Whatever is best those dates.',
    "I couldn't tell you what she would prefer before she sees it.",
  ])('"%s" after the bot asked the target → target deferred, no longer missing', body => {
    const s = buildState({ inquiry: chuck, messages: asked(body), asked: ['target'] })
    expect(s.known.deferred).toEqual(['target'])
    expect(s.missing).not.toContain('target')
  })

  it('red: a real answer is not a deferral', () => {
    const s = buildState({ inquiry: chuck, messages: asked('Salmon please.'), asked: ['target'] })
    expect(s.known.deferred).toEqual([])
    expect(s.missing).toContain('target')
  })

  it('red: "not sure" about the date does not settle the date — it is not a choice for the guide', () => {
    const day = { ...base, partySize: 2 }
    const s = buildState({ inquiry: day, messages: asked('Not sure yet.'), asked: ['exact_date'] })
    expect(s.known.deferred).toEqual([])
    expect(s.missing).toContain('exact_date')
  })

  it('what the model marked deferred stays deferred in later turns (merge keeps it)', () => {
    const s = buildState({ inquiry: chuck, messages: [], extracted: { deferred: ['target'] } })
    expect(s.missing).not.toContain('target')
  })
})
