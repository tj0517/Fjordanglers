/** "Dziś", "Waiting for us" and the follow-ups: the one rule behind them (FA-A.25, FA-A.47). Pure. */
import { describe, expect, it } from 'vitest'
import {
  FOLLOW_UPS, lastFollowUpDay, NO_SILENCE, OPEN_PHASES, standingOf, stepOfMessage, warsawDayOf, type ClientMessage, type FollowUpStep, type StandingFacts,
} from './follow-up'

const TODAY = '2026-12-21'
/** Noon UTC so many days before TODAY. */
const ago = (days: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - days * 86_400_000).toISOString()

let n = 0
const message = (direction: 'inbound' | 'outbound', days: number, more: Partial<ClientMessage> = {}): ClientMessage =>
  ({ id: `m${n++}`, direction, at: ago(days), arrivedAt: ago(days), step: null, ...more })
const ours = (days: number, step: FollowUpStep | 0 | null = null) => message('outbound', days, { step })
const theirs = (days: number, more: Partial<ClientMessage> = {}) => message('inbound', days, more)

/** Messages in any order; the rule gets them newest first. */
function facts({ messages = [], ...over }: Partial<StandingFacts> & { messages?: ClientMessage[] } = {}): StandingFacts {
  return {
    phase: 'qualifying', lostKind: null, createdAt: ago(60), hasForm: true, linkActive: false,
    withClient: [...messages].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    lastWithGuide: null, sentOut: [], returned: null, restoredAt: null, lost: null, skippedAt: null, read: null, ...over,
  }
}
const stand = (over: Parameters<typeof facts>[0], today = TODAY) => standingOf(facts(over), today)
const read = (move: 'us' | 'client' | 'guide' | 'nobody' | null, nextStep: string | null = null, days = -0.01) => ({ at: ago(days), move, nextStep })
const step = (due: { kind: string; step?: number } | null) => (due?.kind === 'client' ? due.step : due?.kind ?? null)

describe('something new', () => {
  it('New nobody has answered: in "Dziś" and "Waiting for us", also days later', () => {
    for (const createdAt of [ago(0), ago(9)]) {
      expect(stand({ phase: 'new', createdAt })).toMatchObject({ due: { kind: 'reply' }, waitingForUs: true, silence: NO_SILENCE })
      expect(stand({ phase: 'new', createdAt, hasForm: false }).due).toEqual({ kind: 'reply' })
    }
  })

  it('New answered by us today: in neither, and we count the client\'s silence from the arrival', () => {
    expect(stand({ phase: 'new', messages: [ours(0)] })).toMatchObject({ due: null, waitingForUs: false, silence: { client: 60, ours: 0, guide: null } })
  })

  it.each(OPEN_PHASES)('%s: the client wrote last → in both until we answer, also with a guide asked since', phase => {
    for (const days of [0, 12]) {
      expect(stand({ phase, messages: [ours(days + 1), theirs(days)], lastWithGuide: { direction: 'outbound', at: ago(0) } }))
        .toMatchObject({ due: { kind: 'reply' }, waitingForUs: true, silence: { client: null, ours: null } })
    }
  })

  it.each(['client', 'nobody'] as const)('the client wrote last only to say they will come back (%s): we wait, and the silence counts from that message', move => {
    const wait = (days: number) => stand({ messages: [ours(9), theirs(days)], read: read(move) })
    expect(wait(1)).toMatchObject({ due: null, waitingForUs: false, silence: { client: 1, ours: null } })
    expect(wait(2)).toMatchObject({ due: { kind: 'client', step: 1, clientDays: 2, ourDays: null }, waitingForUs: false })
  })

  it('a summary read before the client\'s last message is ignored', () => {
    expect(stand({ messages: [ours(5), theirs(1)], read: read('client', null, 2) })).toMatchObject({ due: { kind: 'reply' }, waitingForUs: true })
  })

  it('so is one read before that message reached us, though it was written earlier', () => {
    expect(stand({ messages: [ours(5), theirs(3, { arrivedAt: ago(1) })], read: read('client', null, 2) }).waitingForUs).toBe(true)
  })

  it('a summary without the new field: the Polish text when it is clear, otherwise we owe the reply', () => {
    const messages = [ours(5), theirs(1)]
    expect(stand({ messages, read: read(null, 'Czekać na odpowiedź klienta w sprawie dat.') }).waitingForUs).toBe(false)
    expect(stand({ messages, read: read(null, 'Przygotować ofertę.') }).waitingForUs).toBe(true)
    expect(stand({ messages, read: read(null) }).waitingForUs).toBe(true)
  })

  it('we wrote last but promised to come back (tj, 2026-12-31): in both at once', () => {
    expect(stand({ phase: 'waiting_guide', messages: [theirs(1), ours(0)], read: read('us') })).toMatchObject({ due: { kind: 'reply' }, waitingForUs: true })
  })

  it('the form text is the client\'s word when there is no message: owed outside New, counted from the arrival without one', () => {
    expect(stand({ createdAt: ago(20) })).toMatchObject({ due: { kind: 'reply' }, waitingForUs: true })
    expect(stand({ createdAt: ago(20), hasForm: false })).toMatchObject({ due: { kind: 'client', step: 1 }, silence: { client: 20, ours: null } })
  })
})

describe('follow-ups: the table', () => {
  it('holds the days tj agreed on 2026-12-30', () => {
    expect(FOLLOW_UPS).toEqual({
      collecting:       { waits: [2, 3, 5], toSilent: 4 },
      offer_presented:  { waits: [3, 4, 4], toSilent: 3 },
      awaiting_payment: { waits: [2, 3, 5], toSilent: 4 },
      guide: 1, last: 16, apart: 2,
    })
  })

  // Each follow-up goes out on its day; days are counted from our first message, day 0.
  const ROWS = [
    ['new', [2, 5, 10], 14], ['qualifying', [2, 5, 10], 14], ['offer_presented', [3, 7, 11], 14], ['awaiting_payment', [2, 5, 10], 14],
  ] as const
  it.each(ROWS)('%s: due on days %j and not one day earlier; Went silent on day %i', (phase, days, silentOn) => {
    /** The state on a day, with `sent` follow-ups gone out on time. */
    const on = (day: number, sent: number) => {
      const steps: FollowUpStep[] = [1, 2, 3]
      return stand({ phase, messages: [theirs(day + 1), ours(day, 0), ...days.slice(0, sent).map((d, i) => ours(day - d, steps[i]))] })
    }
    days.forEach((day, i) => {
      expect(on(day - 1, i).due).toBeNull()
      expect(on(day, i).due).toMatchObject({ kind: 'client', step: i + 1 })
      expect(on(day + 30, i).due).toMatchObject({ kind: 'client', step: i + 1 })
    })
    expect(on(silentOn - 1, 3)).toMatchObject({ due: null, goesSilent: false })
    expect(on(silentOn, 3)).toMatchObject({ due: null, goesSilent: true })
  })

  describe('the two counters (tj, 2027-01-01)', () => {
    const on = (day: string, direction: 'inbound' | 'outbound') => message(direction, 0, { at: `${day}T12:00:00Z`, arrivedAt: `${day}T12:00:00Z` })
    const due = (over: Parameters<typeof facts>[0]) => stand(over, '2026-12-31').due

    it('the client\'s silence from their own last message, and our last message beside it', () => {
      expect(due({ phase: 'offer_presented', messages: [on('2026-12-19', 'inbound'), on('2026-12-23', 'outbound'), on('2026-12-26', 'outbound')] }))
        .toEqual({ kind: 'client', step: 2, clientDays: 12, ourDays: 5 })
    })

    it('the client has sent no message: their silence counts from the arrival of the inquiry', () => {
      expect(due({ createdAt: '2026-12-20T12:00:00Z', messages: [on('2026-12-23', 'outbound'), on('2026-12-26', 'outbound')] }))
        .toEqual({ kind: 'client', step: 2, clientDays: 11, ourDays: 5 })
    })

    it('the client wrote last, but we wait: one number, ours is left out', () => {
      expect(due({ messages: [on('2026-12-23', 'outbound'), on('2026-12-27', 'inbound')], read: { at: '2026-12-27T13:00:00Z', move: 'client', nextStep: null } }))
        .toEqual({ kind: 'client', step: 1, clientDays: 4, ourDays: null })
    })

    it('they do not move the day: three days after an offer, however long the client is silent', () => {
      const messages = [on('2026-12-01', 'inbound'), on('2026-12-29', 'outbound')]
      expect(due({ phase: 'offer_presented', messages })).toBeNull()
      expect(stand({ phase: 'offer_presented', messages }, '2027-01-01').due).toEqual({ kind: 'client', step: 1, clientDays: 31, ourDays: 3 })
    })

    describe('without a due follow-up (tj, 2027-01-01, round 2)', () => {
      const from = (direction: 'inbound' | 'outbound', ...days: string[]) => days.map(day => on(day, direction))

      it('an offer, the client silent for 20 days, our second follow-up 3 days ago: nothing due, 20 and 3', () => {
        const messages = [...from('inbound', '2026-12-12'), ...from('outbound', '2026-12-16', '2026-12-19', '2026-12-22', '2026-12-29')]
        expect(stand({ phase: 'offer_presented', messages }, '2027-01-01')).toMatchObject({ due: null, silence: { client: 20, ours: 3, guide: null } })
        // The next day the third one is due, with the same two numbers a day older.
        const next = stand({ phase: 'offer_presented', messages }, '2027-01-02')
        expect(next.due).toEqual({ kind: 'client', step: 3, clientDays: 21, ourDays: 4 })
        expect(next.silence).toEqual({ client: 21, ours: 4, guide: null })
      })

      it('the client has sent no message: from the arrival of the inquiry', () => {
        expect(stand({ createdAt: '2026-12-25T12:00:00Z', messages: from('outbound', '2026-12-31') }, '2027-01-01'))
          .toMatchObject({ due: null, silence: { client: 7, ours: 1 } })
      })

      it('the client wrote last, but we wait: ours is left out', () => {
        const messages = [...from('outbound', '2026-12-30'), ...from('inbound', '2026-12-31')]
        expect(stand({ messages, read: { at: '2026-12-31T13:00:00Z', move: 'client', nextStep: null } }, '2027-01-01'))
          .toMatchObject({ due: null, silence: { client: 1, ours: null } })
      })

      it('we owe the reply, also after a message of ours: neither', () => {
        expect(stand({ messages: from('inbound', '2026-12-20') }, '2027-01-01').silence).toEqual(NO_SILENCE)
        const promised = { messages: [...from('inbound', '2026-12-20'), ...from('outbound', '2026-12-30')], read: { at: '2026-12-30T13:00:00Z', move: 'us' as const, nextStep: null } }
        expect(stand(promised, '2027-01-01')).toMatchObject({ waitingForUs: true, silence: NO_SILENCE })
      })

      it('our message today is 0 days ago', () => {
        expect(stand({ messages: [...from('inbound', '2026-12-28'), ...from('outbound', '2027-01-01')] }, '2027-01-01').silence).toMatchObject({ client: 4, ours: 0 })
      })

      it('Waiting guide: all three', () => {
        const messages = [...from('inbound', '2026-12-26'), ...from('outbound', '2026-12-27')]
        expect(stand({ phase: 'waiting_guide', messages, lastWithGuide: { direction: 'outbound', at: '2026-12-30T12:00:00Z' } }, '2027-01-01'))
          .toMatchObject({ due: { kind: 'guide', days: 2 }, silence: { client: 6, ours: 5, guide: 2 } })
      })
    })
  })

  it('an active payment link takes the row of Awaiting payment in any earlier open phase', () => {
    const messages = [theirs(9), ours(2, 0)]
    expect(stand({ phase: 'offer_presented', messages }).due).toBeNull()
    expect(stand({ phase: 'offer_presented', messages, linkActive: true }).due).toMatchObject({ step: 1 })
    expect(stand({ phase: 'waiting_guide', messages }).due).toBeNull()
    expect(stand({ phase: 'waiting_guide', messages, linkActive: true }).due).toMatchObject({ step: 1 })
  })
})

describe('follow-ups: what counts', () => {
  it('the client writes and it starts again', () => {
    expect(step(stand({ messages: [ours(20), ours(17), ours(12), theirs(5), ours(4)] }).due)).toBe(1)
  })

  it.each(['offer', 'link'] as const)('an %s goes out and it starts again from there', kind => {
    const messages = [theirs(20), ours(19), ours(16), ours(5)]
    expect(step(stand({ messages }).due)).toBe(3)
    expect(step(stand({ messages, sentOut: [{ kind, at: ago(5), messageId: messages[3].id }] }).due)).toBe(1)
  })

  it('"Offer presented" clicked a day after the offer went out does not move the day', () => {
    const over = { phase: 'offer_presented', messages: [theirs(20), ours(19), ours(3)], sentOut: [{ kind: 'offer' as const, at: ago(2), messageId: null }] }
    expect(stand(over).due).toEqual({ kind: 'client', step: 1, clientDays: 20, ourDays: 3 })
  })

  it('two messages of ours one day apart count once', () => {
    expect(step(stand({ messages: [theirs(10), ours(9), ours(5), ours(4)] }).due)).toBe(2)
    expect(step(stand({ messages: [theirs(10), ours(9), ours(8)] }).due)).toBe(1)
  })

  it('a late follow-up moves the next one', () => {
    const messages = [theirs(12), ours(11, 0), ours(2, 1)]
    expect(stand({ messages }).due).toBeNull()
    expect(step(standingOf(facts({ messages }), '2026-12-22').due)).toBe(2)
  })

  it('an old thread with four messages of ours shows the third and never goes silent by itself', () => {
    expect(stand({ messages: [theirs(60), ours(50), ours(45), ours(40), ours(35), ours(30)] })).toMatchObject({ due: { kind: 'client', step: 3 }, goesSilent: false })
  })

  it('a clock change does not shift a day', () => {
    // Summer time ends in Warsaw on 2026-10-25: 23:30 on the 24th is 21:30 UTC, 00:30 on the 27th is 23:30 UTC the day before.
    const at = '2026-10-24T21:30:00Z'
    const messages = [message('outbound', 0, { at, arrivedAt: at })]
    expect(warsawDayOf(at)).toBe('2026-10-24')
    expect(standingOf(facts({ messages }), '2026-10-25').due).toBeNull()
    expect(standingOf(facts({ messages }), warsawDayOf('2026-10-25T23:30:00Z')).due).toEqual({ kind: 'client', step: 1, clientDays: 4, ourDays: 2 })
  })
})

describe('Waiting guide', () => {
  const waiting = (over: Parameters<typeof facts>[0]) => stand({ phase: 'waiting_guide', messages: [theirs(12), ours(11)], ...over })

  it('no follow-up to a client who waits for us; the guide is reminded after 1 day', () => {
    expect(waiting({}).due).toBeNull()
    expect(waiting({ lastWithGuide: { direction: 'outbound', at: ago(0) } }).due).toBeNull()
    expect(waiting({ lastWithGuide: { direction: 'outbound', at: ago(1) } })).toMatchObject({ due: { kind: 'guide', days: 1 }, waitingForUs: false, steps: [] })
    expect(waiting({ lastWithGuide: { direction: 'inbound', at: ago(1) } }).due).toBeNull()
  })

  it('the client owes the answer (tj, 2026-12-31): the row of Collecting info', () => {
    expect(waiting({ read: read('client') }).due).toMatchObject({ kind: 'client', step: 1 })
  })
})

describe('back from Postponed', () => {
  const returned = (days: number) => ({ at: ago(days), byDate: true })
  it('due today and still the next days, until we write; then the ladder starts from that message', () => {
    const before = [theirs(40), ours(39), ours(35), ours(30)]
    for (const days of [0, 1, 6]) expect(stand({ messages: before, returned: returned(days) }).due).toMatchObject({ kind: 'returned', byDate: true })
    expect(stand({ messages: [...before, ours(1)], returned: returned(3) }).due).toBeNull()
    expect(step(stand({ messages: [...before, ours(2)], returned: returned(3) }).due)).toBe(1)
  })
})

describe('the next step', () => {
  it('a due follow-up says what to send, whatever the AI wrote', () => {
    const { nextStep } = stand({ messages: [theirs(9), ours(3)], read: read('client', 'Czekać na odpowiedź klienta.') })
    expect(nextStep).toMatch(/^Wysłać follow-up 1/)
  })

  it('a reply we owe keeps the AI\'s words, unless they are older than the last message or only say to wait', () => {
    const messages = [ours(5), theirs(1)]
    expect(stand({ messages, read: read('us', 'Podać cenę za dwie osoby.') }).nextStep).toBe('Podać cenę za dwie osoby.')
    expect(stand({ messages, read: read('us', 'Podać cenę za dwie osoby.', 3) }).nextStep).toBe('Odpowiedzieć klientowi.')
    expect(stand({ messages, read: read('us', 'Czekać na odpowiedź klienta.') }).nextStep).toBe('Odpowiedzieć klientowi.')
    expect(stand({ messages }).nextStep).toBeNull()
  })
})

describe('Went silent', () => {
  const silent = (over: Parameters<typeof facts>[0] = {}, today = TODAY) => stand({
    phase: 'lost', lostKind: 'silent', messages: [theirs(40), ours(30, 0), ours(20, 3)],
    lost: { at: ago(16), from: 'offer_presented', lastFollowUpOn: TODAY }, ...over,
  }, today)

  it('the last follow-up is due 16 days after the move, not one day earlier, and stays until it is sent', () => {
    expect(lastFollowUpDay(warsawDayOf(ago(16)))).toBe(TODAY)
    expect(silent({}, '2026-12-20')).toMatchObject({ due: null, wentSilent: { since: '2026-12-05', from: 'offer_presented', last: { state: 'planned', on: TODAY } } })
    expect(silent()).toMatchObject({ due: { kind: 'last' }, waitingForUs: false, silence: NO_SILENCE, steps: ['last'] })
    expect(silent({}, '2027-01-20').due).toEqual({ kind: 'last' })
  })

  it('sent once: not due again', () => {
    const sent = silent({ messages: [theirs(40), ours(20, 3), ours(1, 'last')] })
    expect(sent).toMatchObject({ due: null, steps: [], wentSilent: { last: { state: 'sent', on: '2026-12-20' } } })
  })

  it('"No follow-up": not due again, but it can still be written', () => {
    expect(silent({ skippedAt: ago(0) })).toMatchObject({ due: null, steps: ['last'], wentSilent: { last: { state: 'skipped' } } })
  })

  it('a skip from an earlier time in Went silent does not count', () => {
    expect(silent({ skippedAt: ago(20) }).due).toEqual({ kind: 'last' })
  })

  it('never for one lost before this release, which can still get one by hand', () => {
    expect(silent({ lost: { at: ago(90), from: 'qualifying', lastFollowUpOn: null } })).toMatchObject({ due: null, steps: ['last'], wentSilent: { last: null } })
    expect(silent({ lost: null })).toMatchObject({ due: null, wentSilent: { since: null, from: null, last: null } })
  })

  it('never for a classic Lost', () => {
    expect(silent({ lostKind: 'lost' })).toMatchObject({ due: null, waitingForUs: false, wentSilent: null, steps: [] })
  })
})

describe('phases that ask for nothing', () => {
  it.each(['paid', 'completed', 'cancelled', 'postponed'])('%s', phase => {
    expect(stand({ phase, messages: [theirs(30)], lastWithGuide: { direction: 'outbound', at: ago(30) }, returned: { at: ago(0), byDate: true } }))
      .toMatchObject({ due: null, waitingForUs: false, silence: NO_SILENCE, steps: [], goesSilent: false })
  })
})

describe('stepOfMessage(): what the event of a sent message says', () => {
  const now = `${TODAY}T15:00:00Z`
  it.each([
    ['an answer', [ours(9), theirs(3)], null],
    ['an addition the next day', [theirs(5), ours(1)], null],
    ['the first, also before its day in the table', [theirs(5), ours(2)], 1],
    ['the second', [theirs(9), ours(7, 0), ours(4, 1)], 2],
    ['the third, also of an old thread with more', [theirs(60), ours(50), ours(45), ours(40), ours(30)], 3],
  ] as const)('%s', (_name, messages, expected) => {
    expect(stepOfMessage(facts({ phase: 'offer_presented', messages: [...messages] }), now)).toBe(expected)
  })

  it('the last one to a silent client; an addition the next day is none', () => {
    const over = { phase: 'lost', lostKind: 'silent' as const, lost: { at: ago(16), from: 'qualifying', lastFollowUpOn: TODAY } }
    expect(stepOfMessage(facts({ ...over, messages: [theirs(40), ours(20, 3)] }), now)).toBe('last')
    expect(stepOfMessage(facts({ ...over, messages: [theirs(40), ours(20, 3), ours(1, 'last')] }), now)).toBeNull()
  })

  it('the first to a client who wrote last only to say they will come back', () => {
    const messages = [ours(9), theirs(3)]
    expect(stepOfMessage(facts({ messages, read: read('client') }), now)).toBe(1)
    expect(stand({ messages: [...messages, ours(2, 1)], read: read('client') }).due).toBeNull()
  })

  it('none for a promise we keep days later: the ladder starts from that message', () => {
    const messages = [theirs(9), ours(8)]
    expect(stepOfMessage(facts({ messages, read: read('us') }), now)).toBe(0)
    expect(step(stand({ messages: [...messages, ours(2, 0)] }).due)).toBe(1)
  })

  it('none after a return from Postponed, to a client who waits for a guide with us, or in Paid', () => {
    expect(stepOfMessage(facts({ messages: [theirs(40), ours(30)], returned: { at: ago(3), byDate: true } }), now)).toBeNull()
    expect(stepOfMessage(facts({ phase: 'paid', messages: [theirs(40), ours(30)] }), now)).toBeNull()
    expect(stepOfMessage(facts({ phase: 'waiting_guide', messages: [theirs(9), ours(5)] }), now)).toBe(0)
  })
})
