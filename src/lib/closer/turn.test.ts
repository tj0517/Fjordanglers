/**
 * FA-S.01 — one turn with a fake model: the filter, the retry, the handoffs, the gate.
 */

import { describe, it, expect, vi } from 'vitest'
import { closerTurn, closingText } from './turn'
import { buildState, type CloserInquiry } from './state'
import { SMS_RULES } from './config/sms-rules'
import type { CloserKnowledge } from './knowledge'
import type { CloserModel } from './reply'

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
  smsRules: SMS_RULES,
}
const now = new Date('2026-12-10T10:01:00Z')
const send = (text: string, extracted = {}) => ({ action: 'send', text, extracted })
const modelOf = (...answers: unknown[]): CloserModel => {
  const fn = vi.fn()
  for (const a of answers) fn.mockResolvedValueOnce(a)
  return fn
}

describe('closerTurn', () => {
  it('a clean first message is sent with the signature', async () => {
    const r = await closerTurn({
      state: buildState({ inquiry, messages: [] }), kind: 'first', now, knowledge,
      model: modelOf(send("Hi Anna, I'm the FjordAnglers assistant; a person from our team sends the offer. Which date would you like to fish?")),
    })
    expect(r.action).toBe('send')
    expect(r.text).toMatch(/– FjordAnglers assistant$/)
    expect(r.draftViolations).toEqual([[]])
  })

  it('red: a draft that breaks a rule is retried with the reasons; the clean retry goes', async () => {
    const model = modelOf(
      send("Hi Anna, I'm the FjordAnglers assistant; a person from our team sends the offer. It's 1,200 USD. Date?"),
      send("Hi Anna, I'm the FjordAnglers assistant; a person from our team sends the offer. Which date suits you?"),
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
      model: modelOf(send('Great, thanks!', { exact_date: '2027-05-12', price_accepted: true, stay: 'Reykjavik' })),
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
    expect(checkDraft(closingText(false, 'Anna'), { isFirst: false, knowledgeText: '' })).toEqual([])
  })
})

describe('SMS_RULES', () => {
  it('stays within 1,500 characters', () => {
    expect(SMS_RULES.length).toBeLessThanOrEqual(1500)
  })
})
