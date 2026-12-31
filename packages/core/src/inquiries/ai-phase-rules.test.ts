import { describe, expect, it } from 'vitest'
import type { InquiryAnswer, ThreadEntry } from '../ai/read-inquiry'
import { amountsIn, decidePhase, returnDate, sentPrice, type PhaseState } from './ai-phase-rules'
import { STATUSES } from './state'

const entry = (ref: string, from: ThreadEntry['from'], to: ThreadEntry['to'], at: string, text = 'text', extra: Partial<ThreadEntry> = {}): ThreadEntry =>
  ({ ref, kind: 'message', messageId: `id-${ref}`, from, to, channel: 'email', delivered: true, at, text, ...extra })

const CLIENT = entry('m1', 'client', 'fjordanglers', '2026-12-01T10:00:00Z')
const PRICE  = entry('m2', 'fjordanglers', 'client', '2026-12-02T10:00:00Z', 'Two days from the boat: 1 200 EUR for both of you.')
const GUIDE  = entry('m3', 'guide', 'fjordanglers', '2026-12-02T09:00:00Z', 'I can do it for 1000 EUR')

const answer = (over: Partial<InquiryAnswer>): InquiryAnswer => ({
  phase: 'keep', evidence: null, reason: 'powód', lost_reason_code: null, return_date: null, offer: null,
  summary: { headline: 'Chce 2 dni', agreed: [], missing: [], next_step: null, whose_move: 'nobody' },
  trip: { country: null, region: null, party_size: null, days: null },
  ...over,
})
const offer = (over: Partial<NonNullable<InquiryAnswer['offer']>> = {}): InquiryAnswer['offer'] =>
  ({ message: 'm2', price_quote: '1 200 EUR', total_amount: 1200, currency: 'EUR', ...over })
const state = (status: string, over: Partial<PhaseState> = {}): PhaseState =>
  ({ status, lastManualAt: null, phaseSince: '2026-11-30T10:00:00Z', lastEvidenceId: null, ...over })

const OPEN = ['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment'] as const
const offered = answer({ phase: 'offer_presented', evidence: 'm2', offer: offer() })

describe('phases the AI never sets', () => {
  it.each(['new', 'awaiting_payment', 'paid', 'completed', 'cancelled'] as const)('%s is refused from every other phase', to => {
    for (const from of STATUSES.filter(s => s !== to)) {
      expect(decidePhase(answer({ phase: to, evidence: 'm1' }), [CLIENT], state(from)), from)
        .toEqual({ kind: 'refuse', refusal: 'phase_not_allowed' })
    }
  })
  it.each(['paid', 'handed_over', 'completed', 'cancelled', 'postponed'])('from %s it changes nothing, whatever the client wrote', from => {
    for (const to of ['lost', 'qualifying', 'waiting_guide', 'offer_presented'] as const) {
      expect(decidePhase(answer({ phase: to, evidence: 'm1' }), [CLIENT], state(from)), to).toMatchObject({ kind: 'refuse' })
    }
  })
  it('New goes neither to Collecting info nor, past the table, to Offer presented', () => {
    expect(decidePhase(answer({ phase: 'qualifying', evidence: 'm1' }), [CLIENT], state('new'))).toMatchObject({ refusal: 'phase_not_allowed' })
    expect(decidePhase(offered, [CLIENT, PRICE], state('new'))).toMatchObject({ refusal: 'phase_not_allowed' })
  })
})

describe('evidence', () => {
  it('Offer presented: our delivered message with the quoted price', () => {
    expect(decidePhase(offered, [CLIENT, PRICE], state('waiting_guide'))).toMatchObject({ kind: 'move', to: 'offer_presented' })
  })
  it.each([
    ['the guide\'s own price', [CLIENT, GUIDE], 'm3', offer({ message: 'm3', price_quote: '1000 EUR' }), 'evidence_wrong_kind'],
    ['a message of ours that failed', [{ ...PRICE, delivered: false }], 'm2', offer(), 'evidence_not_delivered'],
    ['our message to a guide', [{ ...PRICE, to: 'guide' as const }], 'm2', offer(), 'evidence_wrong_kind'],
    ['a price that is not in our message', [PRICE], 'm2', offer({ price_quote: '900 EUR' }), 'no_price_in_evidence'],
    ['a message without a quoted price', [PRICE], 'm2', null, 'no_price_in_evidence'],
    ['an entry that does not exist', [PRICE], 'm9', offer({ message: 'm9' }), 'evidence_unknown'],
  ])('Offer presented is refused for %s', (_name, thread, evidence, quoted, refusal) => {
    expect(decidePhase(answer({ phase: 'offer_presented', evidence, offer: quoted }), thread, state('waiting_guide')))
      .toEqual({ kind: 'refuse', refusal })
  })
  it('Waiting guide: our message to the client or a guide, or a request from the panel; never the client\'s details', () => {
    const request = entry('g1', 'fjordanglers', 'guide', '2026-12-02T10:00:00Z', '', { kind: 'guide_request', messageId: null })
    const toGuide = { ...PRICE, to: 'guide' as const }
    for (const e of [PRICE, toGuide, request]) {
      expect(decidePhase(answer({ phase: 'waiting_guide', evidence: e.ref }), [CLIENT, e], state('qualifying'))).toMatchObject({ kind: 'move' })
    }
    expect(decidePhase(answer({ phase: 'waiting_guide', evidence: 'm1' }), [CLIENT], state('qualifying'))).toMatchObject({ refusal: 'evidence_wrong_kind' })
  })
  describe('back to Collecting info on our own question to the client', () => {
    const since = { phaseSince: '2026-12-01T09:00:00Z' }
    const ask = answer({ phase: 'qualifying', evidence: 'm2' })
    it.each(['waiting_guide', 'offer_presented', 'awaiting_payment'])('from %s: yes, when the client has written since', from => {
      expect(decidePhase(ask, [CLIENT, PRICE], state(from, since))).toMatchObject({ kind: 'move', to: 'qualifying' })
    })
    it.each(['waiting_guide', 'offer_presented', 'awaiting_payment'])('from %s: no, with nothing new from the client', from => {
      for (const [thread, s] of [
        [[PRICE], since], [[CLIENT, PRICE], { phaseSince: '2026-12-01T11:00:00Z' }], [[CLIENT, PRICE], { phaseSince: null }],
        [[GUIDE, PRICE], since],
      ] as const) {
        expect(decidePhase(ask, [...thread], state(from, s))).toMatchObject({ kind: 'refuse' })
      }
    })
    it('not from Lost, not on an undelivered message, one to a guide, or one older than a person\'s change', () => {
      expect(decidePhase(ask, [CLIENT, PRICE], state('lost', since))).toMatchObject({ refusal: 'evidence_wrong_kind' })
      expect(decidePhase(ask, [CLIENT, { ...PRICE, delivered: false }], state('waiting_guide', since))).toMatchObject({ kind: 'refuse' })
      expect(decidePhase(ask, [CLIENT, { ...PRICE, to: 'guide' }], state('waiting_guide', since))).toMatchObject({ refusal: 'evidence_wrong_kind' })
      expect(decidePhase(ask, [CLIENT, PRICE], state('waiting_guide', { ...since, lastManualAt: '2026-12-03T10:00:00Z' })))
        .toMatchObject({ refusal: 'evidence_older_than_manual_change' })
    })
  })
  it.each(['lost', 'postponed'] as const)('%s needs the client\'s own message', to => {
    const said = { phase: to, return_date: { year: 2099, month: 3, day: null } }
    expect(decidePhase(answer({ ...said, evidence: 'm1' }), [CLIENT, PRICE], state('offer_presented'))).toMatchObject({ kind: 'move', to })
    expect(decidePhase(answer({ ...said, evidence: 'm2' }), [CLIENT, PRICE], state('offer_presented'))).toMatchObject({ refusal: 'evidence_wrong_kind' })
    expect(decidePhase(answer({ ...said, evidence: 'm3' }), [CLIENT, GUIDE], state('offer_presented'))).toMatchObject({ refusal: 'evidence_wrong_kind' })
  })
  it('Lost never says the client went silent', () => {
    expect(decidePhase(answer({ phase: 'lost', evidence: 'm1', lost_reason_code: 'client_silent' }), [CLIENT], state('qualifying')))
      .toMatchObject({ lostReasonCode: 'other' })
  })
})

describe('what is older does not count', () => {
  it.each(OPEN)('a person\'s change of the phase holds in %s until something newer arrives', from => {
    const lost = answer({ phase: 'lost', evidence: 'm1' })
    expect(decidePhase(lost, [CLIENT], state(from, { lastManualAt: '2026-12-01T10:00:01Z' }))).toMatchObject({ refusal: 'evidence_older_than_manual_change' })
    expect(decidePhase(lost, [CLIENT], state(from, { lastManualAt: '2026-12-01T09:59:59Z' }))).toMatchObject({ kind: 'move' })
  })
  it('the message behind the last AI change does not justify going back to it', () => {
    const later = { ...CLIENT, ref: 'm4', messageId: 'id-m4', at: '2026-12-03T10:00:00Z' }
    expect(decidePhase(offered, [PRICE, later], state('qualifying', { lastEvidenceId: 'id-m4' }))).toMatchObject({ refusal: 'evidence_older_than_phase' })
  })
  it('Lost reopens on the client\'s later message only, and only to Collecting info or Postponed with a date', () => {
    const back = answer({ phase: 'qualifying', evidence: 'm1' })
    expect(decidePhase(back, [CLIENT], state('lost'))).toMatchObject({ kind: 'move', to: 'qualifying' })
    expect(decidePhase(back, [CLIENT, PRICE], state('lost', { phaseSince: '2026-12-01T11:00:00Z' }))).toMatchObject({ refusal: 'evidence_older_than_phase' })
    // No event says when it was lost: only the last word of the thread counts.
    expect(decidePhase(back, [CLIENT], state('lost', { phaseSince: null }))).toMatchObject({ kind: 'move' })
    expect(decidePhase(back, [CLIENT, PRICE], state('lost', { phaseSince: null }))).toMatchObject({ refusal: 'evidence_older_than_phase' })
    expect(decidePhase(answer({ phase: 'qualifying', evidence: 'm2' }), [CLIENT, PRICE], state('lost'))).toMatchObject({ refusal: 'evidence_wrong_kind' })
    expect(decidePhase(offered, [PRICE], state('lost'))).toMatchObject({ refusal: 'phase_not_allowed' })
    const later = (return_date: InquiryAnswer['return_date']) => decidePhase(answer({ phase: 'postponed', evidence: 'm1', return_date }), [CLIENT], state('lost'))
    expect(later({ year: 2099, month: 3, day: null })).toMatchObject({ kind: 'move', to: 'postponed', postponedUntil: '2099-03-01' })
    expect(later(null)).toMatchObject({ refusal: 'no_usable_return_date' })
  })
  it('Awaiting payment: our own message with the link moves nothing; the client\'s later message does', () => {
    const since = { phaseSince: '2026-12-02T08:00:00Z' }
    expect(decidePhase(offered, [CLIENT, PRICE], state('awaiting_payment', since))).toMatchObject({ refusal: 'evidence_older_than_phase' })
    const resigns = { ...CLIENT, at: '2026-12-03T10:00:00Z' }
    expect(decidePhase(answer({ phase: 'lost', evidence: 'm1' }), [PRICE, resigns], state('awaiting_payment', since))).toMatchObject({ kind: 'move', to: 'lost' })
  })
})

describe('the date of coming back', () => {
  const on = (y: number | null, m: number | null, d: number | null, said = '2026-12-19T10:00:00Z') => returnDate({ year: y, month: m, day: d }, said, '2026-12-19')
  it.each([
    ['in March: the first day of the next March', on(null, 3, null), '2027-03-01'],
    ['12 March', on(null, 3, 12), '2027-03-12'],
    ['December, said in December: the next one', on(null, 12, null), '2027-12-01'],
    ['later this month', on(null, 12, 28), '2026-12-28'],
    ['March 2028', on(2028, 3, null), '2028-03-01'],
    ['a March that has passed since the message', on(null, 3, null, '2026-01-10T10:00:00Z'), null],
    ['next year, no month', on(2027, null, null), null],
    ['a date that does not exist', on(2027, 2, 30), null],
    ['nothing said', returnDate(null, '2026-12-19T10:00:00Z', '2026-12-19'), null],
  ])('%s', (_name, got, want) => expect(got).toBe(want))
  it('without a usable date the phase stays', () => {
    expect(decidePhase(answer({ phase: 'postponed', evidence: 'm1' }), [CLIENT], state('qualifying')))
      .toEqual({ kind: 'refuse', refusal: 'no_usable_return_date' })
  })
})

describe('the price we sent', () => {
  it('reads amounts as people write them', () => {
    expect(amountsIn('1 200 EUR, 1.200,50, 1,200 or 950; 12.5')).toEqual([120000, 120050, 120000, 95000, 1250])
  })
  it('is taken only from our delivered message, with the number and the currency in it', () => {
    const price = (o: InquiryAnswer['offer'], thread = [PRICE, GUIDE]) => sentPrice(answer({ offer: o }), thread)
    expect(price(offer())).toEqual({ cents: 120000, currency: 'EUR' })
    expect(price(offer({ total_amount: 2400 }))).toBeNull()                                              // multiplied
    expect(price(offer({ currency: 'USD' }))).toBeNull()                                                  // not in the text
    expect(price(offer({ total_amount: null }))).toBeNull()                                               // per person
    expect(price(offer({ message: 'm3', price_quote: '1000 EUR', total_amount: 1000 }))).toBeNull()        // the guide's
    expect(price(offer(), [{ ...PRICE, delivered: false }])).toBeNull()
  })
})
