/**
 * FA-S.01 — one turn with a fake model: the filter, the retry, the handoffs, the gate.
 */

import { describe, it, expect, vi } from 'vitest'
import { closerTurn, closingText } from './turn'
import { buildState, type CloserInquiry, type CloserMessage } from './state'
import type { CloserKnowledge } from './knowledge'
import type { CloserModel } from './reply'
import { firstIntro } from './rules'

const inquiry: CloserInquiry = {
  id: 'i1', firstName: 'Anna', tripCountry: 'Iceland', tripLength: '1', pageTitle: null, pageSlug: null,
  brief: null, formText: null, requestedDates: [], partySize: 2, phone: '+48600100200',
  createdAt: new Date('2026-12-10T10:00:00Z'), status: 'new',
}
const knowledge: CloserKnowledge = {
  destination: {
    id: 'k1', kind: 'destination', country: 'Iceland', guide_id: null, title: 'Iceland',
    body: 'Sea trout: from about 1,500 USD per day for 1–2 anglers.',
  },
  tone: [],
  smsRules: '=== SMS RULES ===\n- Answer the client\'s question first.',
}
const now = new Date('2026-12-10T10:01:00Z')
const send = (text: string, extracted = {}, asked: string | null = null) => ({ action: 'send', text, asked, extracted })
const modelOf = (...answers: unknown[]): CloserModel => {
  const fn = vi.fn()
  for (const a of answers) fn.mockResolvedValueOnce(a)
  return fn
}

describe('closerTurn', () => {
  it('a clean first message is sent with the intro and without the signature', async () => {
    const r = await closerTurn({
      state: buildState({ inquiry, messages: [] }), kind: 'first', now, knowledge,
      model: modelOf(send('Which date would you like to fish?')),
    })
    expect(r.action).toBe('send')
    expect(r.text).toBe(`${firstIntro('Anna')} Which date would you like to fish?`)
    expect(r.draftViolations).toEqual([[]])
  })

  it('red: a draft that breaks a rule is retried with the reasons; the clean retry goes', async () => {
    const model = modelOf(
      send("It's 1,200 USD. Which date suits you?"),
      send('Which date suits you?'),
    )
    const r = await closerTurn({ state: buildState({ inquiry, messages: [] }), kind: 'first', now, knowledge, model })
    expect(r.action).toBe('send')
    expect(r.draftViolations[0]!.map(v => v.rule)).toContain('price_not_in_knowledge')
    expect(vi.mocked(model).mock.calls[1]![0].retryFeedback).toContain('price_not_in_knowledge')
  })

  it('red: two broken drafts → handed to a person, nothing sent', async () => {
    const bad = send('Your guide is free on the 12th! Reply YES')
    const r = await closerTurn({ state: buildState({ inquiry, messages: [] }), kind: 'first', now, knowledge, model: modelOf(bad, bad) })
    expect(r).toMatchObject({ action: 'handoff', handoffReason: 'rules_rejected', text: null })
    expect(r.rejectedDrafts).toHaveLength(2)
  })

  it('everything known → ONE closing SMS, decided by the checklist', async () => {
    const messages = [{ author: 'bot' as const, channel: 'sms', body: 'x', at: now }, { author: 'client' as const, channel: 'sms', body: 'May 12, 2 of us, fine, Reykjavik', at: now }]
    const r = await closerTurn({
      state: buildState({ inquiry, messages }), kind: 'reply', now, knowledge,
      model: modelOf(send('Great, thanks!', { exact_date: '2027-05-12', stay: 'Reykjavik' })),
    })
    expect(r).toMatchObject({ action: 'handoff', handoffReason: 'ready_for_offer', text: closingText(false, 'Anna') })
  })

  it.each(['price_objection', 'complaint', 'guide_contact', 'unsure'])('handoff for %s sends nothing', async reason => {
    const messages = [{ author: 'client' as const, channel: 'sms', body: 'x', at: now }]
    const r = await closerTurn({
      state: buildState({ inquiry, messages }), kind: 'reply', now, knowledge,
      model: modelOf({ action: 'handoff', handoffReason: reason, extracted: {} }),
    })
    expect(r).toMatchObject({ action: 'handoff', handoffReason: reason, text: null })
  })

  it('red: the gate stops the turn before the model is called', async () => {
    const model = modelOf()
    const r = await closerTurn({ state: buildState({ inquiry, messages: [], handedOff: true }), kind: 'first', now, knowledge, model })
    expect(r.action).toBe('blocked')
    expect(model).not.toHaveBeenCalled()
  })

  it('red: a malformed model answer hands over, nothing sent', async () => {
    const r = await closerTurn({ state: buildState({ inquiry, messages: [] }), kind: 'first', now, knowledge, model: modelOf({ action: 'send' }) })
    expect(r).toMatchObject({ action: 'handoff', handoffReason: 'model_error', text: null })
  })

  it('the closing texts pass every hard rule', async () => {
    const { checkDraft } = await import('./rules')
    expect(checkDraft(closingText(true, 'Anna'), { isFirst: true, knowledgeText: '' })).toEqual([])
    expect(checkDraft(closingText(false, 'Anna'), { knowledgeText: '' })).toEqual([])
  })

  describe('the first SMS always opens with the intro (code, not the model)', () => {
    const intro = firstIntro('Anna')

    it.each([
      ['no greeting from the model', 'Which date would you like to fish?'],
      ['the model greets anyway', 'Hi Anna! Which date would you like to fish?'],
      ['the model introduces itself badly', 'Which date? I am Tymon.'],
    ])('%s', async (_label, draft) => {
      const clean = send('Which date would you like to fish?')
      const r = await closerTurn({ state: buildState({ inquiry, messages: [] }), kind: 'first', now, knowledge, model: modelOf(send(draft), clean) })
      expect(r.action).toBe('send')
      expect(r.text!.startsWith(intro)).toBe(true)
      expect(r.text!.match(/\bHi\b/gi)).toHaveLength(1)
    })

    it('a form complete before anyone wrote: the closing SMS is the first, with the intro', async () => {
      const full: CloserInquiry = { ...inquiry, requestedDates: ['2027-05-12'], formText: 'Staying in Reykjavik, price is fine' }
      const state = buildState({ inquiry: full, messages: [], extracted: { exact_date: '2027-05-12', anglers: 2, stay: 'Reykjavik', month: null, days: null, target: null } })
      const r = await closerTurn({ state, kind: 'first', now, knowledge, model: modelOf() })
      expect(r).toMatchObject({ action: 'handoff', handoffReason: 'ready_for_offer' })
      expect(r.text!.startsWith(intro)).toBe(true)
    })

    it('a reply does not repeat the intro', async () => {
      const messages = [{ author: 'bot' as const, channel: 'sms', body: 'x', at: now }, { author: 'client' as const, channel: 'sms', body: 'May', at: now }]
      const r = await closerTurn({ state: buildState({ inquiry, messages }), kind: 'reply', now, knowledge, model: modelOf(send('Which day in May?')) })
      expect(r.text!.startsWith(intro)).toBe(false)
    })
  })

  describe("red proof on Chuck's thread (83fc9cd8): never ask the target twice", () => {
    const chuck: CloserInquiry = {
      ...inquiry, firstName: 'Chuck', tripLength: '2-3',
      brief: { days: 2, anglers: 1, dates_mode: 'flexible', flex_month: '2027-08', non_anglers: 1, skill_level: 3 },
      formText: "Aug 19-20 or Sep 1-2 would be ideal. Hoping to fish for big browns or salmon depending on what's best those dates.",
    }
    const t = (min: number) => new Date(Date.UTC(2026, 11, 8, 2, min))
    const asked1: CloserMessage = { author: 'bot', channel: 'sms', body: `${firstIntro('Chuck')} Brown trout or Atlantic salmon?`, at: t(15) }
    const later = (body: string): CloserMessage[] => [asked1, { author: 'client', channel: 'sms', body, at: t(31) }]
    const askTargetAgain = send('Sea trout are sea-run browns. Which appeals most, brown trout or salmon?', {}, 'target')

    it('red: the model asks the target again → rejected, retried, then handed over; nothing sent', async () => {
      const state = buildState({ inquiry: chuck, messages: later('also to clarify; are sea trout sea run browns?'), asked: ['target'] })
      const r = await closerTurn({ state, kind: 'reply', now: t(32), knowledge, model: modelOf(askTargetAgain, askTargetAgain) })
      expect(r.draftViolations.map(v => v.map(x => x.rule))).toEqual([['reasked'], ['reasked']])
      expect(r).toMatchObject({ action: 'handoff', handoffReason: 'rules_rejected', text: null })
    })

    it('the retry that answers without re-asking goes out', async () => {
      const state = buildState({ inquiry: chuck, messages: later('also to clarify; are sea trout sea run browns?'), asked: ['target'] })
      const r = await closerTurn({ state, kind: 'reply', now: t(32), knowledge, model: modelOf(askTargetAgain, send('Yes, sea trout are sea-run brown trout.', {}, null)) })
      expect(r.action).toBe('send')
      expect(r.text).toMatch(/^Yes, sea trout are sea-run brown trout\./)
    })

    it('"might depend on…" settles the target: the checklist is complete, the closing SMS goes, the model cannot re-ask', async () => {
      const state = buildState({ inquiry: chuck, messages: later('The choice of brown trout vs salmon might depend on what part of Iceland she wants to see more.'), asked: ['target'] })
      expect(state.missing).toEqual([])
      const r = await closerTurn({ state, kind: 'reply', now: t(32), knowledge, model: modelOf(askTargetAgain) })
      expect(r).toMatchObject({ action: 'handoff', handoffReason: 'ready_for_offer', text: closingText(false, 'Chuck') })
    })
  })
})

describe('asked if human (tj 2026-12-14)', () => {
  const at = (m: number) => new Date(now.getTime() + m * 60_000)
  const thread = (clientText: string): CloserMessage[] => [
    { author: 'bot', channel: 'sms', body: `${firstIntro('Anna')} Which date suits you?`, at: at(1) },
    { author: 'client', channel: 'sms', body: clientText, at: at(3) },
  ]

  it.each(['Are you a bot?', 'May 12. Wait, am I talking to a real person?', 'r u human'])(
    'red: %j → "automated assistant" SMS, handed over (asked_if_human), no model call', async clientText => {
      const model = vi.fn()
      const r = await closerTurn({ state: buildState({ inquiry, messages: thread(clientText) }), kind: 'reply', now: at(4), knowledge, model })
      expect(r).toMatchObject({ action: 'handoff', handoffReason: 'asked_if_human' })
      expect(r.text).toBe("I'm FjordAnglers' automated assistant. A person from our team will get back to you.")
      expect(model).not.toHaveBeenCalled()
    })

  it('an ordinary reply goes to the model as before', async () => {
    const model = modelOf(send('Where will you stay?', { exact_date: '2027-05-12' }, 'stay'))
    const r = await closerTurn({ state: buildState({ inquiry, messages: thread('May 12 please') }), kind: 'reply', now: at(4), knowledge, model })
    expect(r.action).toBe('send')
    expect(r.text).toBe('Where will you stay?')     // no signature
  })

  it('red: a model draft that claims to be a person is never sent', async () => {
    const human = send("Yes, I'm a real person! Where will you stay?", {}, 'stay')
    const r = await closerTurn({ state: buildState({ inquiry, messages: thread('May 12 please') }), kind: 'reply', now: at(4), knowledge, model: modelOf(human, human) })
    expect(r).toMatchObject({ action: 'handoff', handoffReason: 'rules_rejected', text: null })
    expect(r.draftViolations.flat().map(v => v.rule)).toContain('claims_human')
  })
})
