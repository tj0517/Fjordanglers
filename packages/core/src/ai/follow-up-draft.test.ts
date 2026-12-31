/** What a follow-up is written from (FA-A.47): the prompt, on the real local database, with a fake model. */
import { afterEach, beforeAll, afterAll, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries, type TestInquiry, type TestMessage } from '@fa/db/testing/inquiries'
import type { ChannelConfig } from '../channels/config'
import type { FollowUpStep } from '../inquiries/follow-up'
import { CardReplyError, draftCardReply } from '../messages/card-reply'
import { followUpSection, type FollowUpContext } from './follow-up-prompt'

const db = createServiceClient()
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const day = (days: number) => ago(-days).slice(0, 10)
const client = (days: number, body = 'We would love a few days on the water'): TestMessage => ({ who: 'client', at: ago(days), arrived: ago(days), body })
const us = (days: number, body = 'Which dates suit you?'): TestMessage => ({ who: 'us', at: ago(days), arrived: ago(days), body })

const CHANNELS: ChannelConfig = {
  email:     { from: 'FA <fa@example.invalid>', apiKey: undefined, isFaked: () => true, logFakeSend: () => {} },
  whatsapp:  { phoneNumberId: undefined, accessToken: undefined },
  instagram: { accessToken: undefined },
  sms:       { accountSid: 'ACtest-not-real', authToken: 'test-not-real', from: '+15005550006', isFaked: () => true, logFakeSend: () => {} },
}
/** staff@seed.test */
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
/** The price of the made-up offer, and what the guide gets of it. */
const [PRICE, GUIDE_PRICE] = [432_100, 360_083]
/** Has no entry of its own in the seed. */
const COUNTRY = 'Finland'

let cleanUp: (() => Promise<void>)[] = []
/** In the seed, with a knowledge entry that names their rates. */
const guideId = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
let entryId = ''
beforeAll(async () => {
  const { data, error } = await db.from('agent_knowledge')
    .insert({ kind: 'destination', country: COUNTRY, title: 'Test entry', body: 'A guided day: 777 EUR for 2 anglers.', active: true }).select('id').single()
  if (error != null) throw new Error(error.message)
  entryId = data.id
})
afterAll(async () => { await db.from('agent_knowledge').delete().eq('id', entryId) })
afterEach(async () => {
  for (const remove of cleanUp) await remove()
  cleanUp = []
})

async function make(inquiry: TestInquiry, offer: { status: string } | null = null): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ ...inquiry, row: { created_at: ago(90), angler_phone: '+14155552671', message: 'Hello', ...inquiry.row } }])
  cleanUp.push(remove)
  if (offer != null) {
    const { data, error } = await db.rpc('offer_card_save', {
      p_inquiry_id: ids[0], p_actor: STAFF, p_new: true, p_guide_id: guideId, p_location: COUNTRY, p_label: 'Full day',
      p_client_cents: PRICE, p_guide_cents: GUIDE_PRICE, p_currency: 'EUR', p_eur_rate: 1, p_party_size: 2, p_trip_days: 3, p_date_from: '2027-06-10', p_date_to: '2027-06-12',
    })
    if (error != null) throw new Error(error.message)
    if (offer.status !== 'draft') {
      const { error: statusError } = await db.from('offers').update({ status: offer.status }).eq('id', data)
      if (statusError != null) throw new Error(statusError.message)
    }
  }
  return ids[0]
}

async function promptFor(inquiryId: string, followUp?: FollowUpStep, channel: 'email' | 'sms' = 'email', hint = ''): Promise<string> {
  let prompt = ''
  await draftCardReply(db, { inquiryId, channel, hint, followUp }, { channels: CHANNELS, apiKey: undefined, complete: async p => { prompt = p; return '<email>x</email>' } })
  return prompt
}
const section = (prompt: string) => /=== FOLLOW-UP ===[\s\S]*?(?==== (?:WHAT THIS REPLY|OUTPUT FORMAT))/.exec(prompt)?.[0] ?? ''

describe('the first three', () => {
  it('an ordinary reply has no follow-up section', async () => {
    const id = await make({ row: { status: 'qualifying' }, messages: [client(9), us(3)] })
    expect(await promptFor(id)).not.toContain('=== FOLLOW-UP ===')
  })

  it.each([[1, 'Name the emotion'], [2, 'Hand over the initiative'], [3, 'easy to answer "no"']] as const)('step %i carries its own purpose and no other', async (step, purpose) => {
    const id = await make({ row: { status: 'qualifying' }, messages: [client(9), us(3)] })
    const text = section(await promptFor(id, step))
    expect(text).toContain(`This message is follow-up ${step} of 3.`)
    for (const other of ['Name the emotion', 'Hand over the initiative', 'easy to answer "no"', 'rough picture']) expect(text.includes(other)).toBe(other === purpose)
    expect(text).toContain('replaces the "Follow-up ladder" of the Tone entry')
  })

  it('carries the offer with the client\'s price, the link, the dates, what we asked, the earlier follow-ups and the hint', async () => {
    const id = await make({
      row: { status: 'awaiting_payment', requested_dates: [day(30), day(31)] },
      messages: [client(20), us(12, 'Here is the offer for June'), us(9, 'What still feels open to you?')],
    }, { status: 'accepted' })
    await db.from('inquiries').update({ deposit_payment_link_id: 'plink_test' }).eq('id', id)
    const prompt = await promptFor(id, 2, 'email', 'ask about the flights')
    const text = section(prompt)
    for (const fact of ['4,321 EUR', '10–12 Jun 2027', 'Fishing days: 3', 'Anglers: 2', 'Payment link: active', 'silent for 9 days', `(the first is 30 days away)`]) expect(text).toContain(fact)
    expect(text).toMatch(/last asked or proposed[^"]*"""\nHere is the offer for June\n"""/)
    expect(text).toMatch(/Follow-ups sent so far, not to be repeated:\n"""\nWhat still feels open to you\?\n"""/)
    expect(text).toContain('unease before paying')
    expect(prompt).toContain('ask about the flights')
    expect(prompt.indexOf('=== FOLLOW-UP ===')).toBeGreaterThan(prompt.indexOf('=== CONVERSATION ==='))
  })

  it('RED: never the guide\'s price, neither of the offer nor from the guide\'s own messages', async () => {
    const id = await make({
      row: { status: 'offer_presented', assigned_guide_id: guideId },
      messages: [
        client(20), us(9, 'Here is the offer'),
        { who: 'us-to-guide', at: ago(15), body: 'What would three days cost?' }, { who: 'guide', at: ago(14), body: 'I can do it for 3600.83' },
      ],
    }, { status: 'presented' })
    for (const step of [1, 2, 3] as const) {
      const prompt = await promptFor(id, step)
      expect(prompt).toContain('4,321 EUR')
      expect(prompt).not.toMatch(/3,?600\.83|360083|What would three days cost|450 EUR per day/)
    }
  })

  it('the panel\'s offer, still `draft` after it was sent, is the client\'s; changed since, it is not', async () => {
    const id = await make({ row: { status: 'offer_presented' }, messages: [client(20), us(9, 'Here is the offer')] }, { status: 'draft' })
    expect(section(await promptFor(id, 1))).toContain('it stands in our own messages above')
    const sent = await db.from('inquiry_events').insert({ inquiry_id: id, type: 'message.sent', actor_kind: 'admin', source: 'app', payload: { counterpart: 'angler', offer: true } })
    expect(sent.error).toBeNull()
    expect(section(await promptFor(id, 1))).toContain('4,321 EUR')
    await db.from('offers').update({ location: 'Elsewhere' }).eq('inquiry_id', id)
    expect(section(await promptFor(id, 1))).not.toContain('4,321 EUR')
  })

  it('an offer we have only drafted is not the client\'s', async () => {
    const id = await make({ row: { status: 'qualifying' }, messages: [client(9), us(3)] }, { status: 'draft' })
    expect(section(await promptFor(id, 1))).toContain('Offer: none yet.')
  })

  it('as an SMS: the same purpose, shorter', async () => {
    const id = await make({ row: { status: 'qualifying' }, messages: [client(9), us(3)] })
    expect(section(await promptFor(id, 1, 'sms'))).toContain('one or two sentences')
  })

  it('RED: refused when the client wrote, and the last one is only for a client who went silent', async () => {
    const answered = await make({ row: { status: 'qualifying' }, messages: [us(9), client(1)] })
    const waiting = await make({ row: { status: 'qualifying' }, messages: [client(9), us(3)] })
    await expect(promptFor(answered, 1)).rejects.toThrow(CardReplyError)
    await expect(promptFor(waiting, 'last')).rejects.toThrow(CardReplyError)
    const classic = await make({ row: { status: 'lost', lost_reason_code: 'price' }, messages: [client(9), us(3)] })
    await expect(promptFor(classic, 'last')).rejects.toThrow(CardReplyError)
  })
})

describe('the last one', () => {
  const silent = (row: TestInquiry['row'] = {}): TestInquiry => ({ row: { status: 'lost', lost_reason_code: 'client_silent', ...row }, messages: [client(60), us(40)] })

  it('with an offer: its figures only', async () => {
    const id = await make(silent({ trip_country: COUNTRY }), { status: 'presented' })
    const text = section(await promptFor(id, 'last'))
    expect(text).toContain('Every figure comes from the offer below')
    expect(text).toContain('4,321 EUR')
    expect(text).not.toContain('Give as many confirmed details')
  })

  it('without one: the entry of the country, and never a day price turned into a trip price', async () => {
    const id = await make(silent({ trip_country: COUNTRY }))
    const prompt = await promptFor(id, 'last')
    expect(prompt).toContain('777 EUR')
    expect(section(prompt)).toMatch(/comes from the Destination entry[\s\S]*Never turn a day price into a trip price/)
  })

  it('with neither: only the question, and no price anywhere in the prompt\'s facts', async () => {
    const id = await make(silent({ trip_country: 'Sweden' }))
    const prompt = await promptFor(id, 'last')
    expect(section(prompt)).toContain('Write only the question')
    expect(prompt).not.toContain('777 EUR')
    expect(section(prompt)).not.toMatch(/\d (EUR|USD|NZD)/)
  })

  it('dates that have passed: the next season', async () => {
    const id = await make(silent({ requested_dates: [day(-20)] }))
    expect(section(await promptFor(id, 'last'))).toMatch(/they have passed[\s\S]*ask about it/)
  })
})

it('every text keeps the rules for all four, and none has an old ladder phrase of its own', () => {
  const context: FollowUpContext = {
    step: 1, today: '2026-12-31', daysSilent: 1, lastSent: null, earlier: [], linkActive: false, offer: null, offerSent: true, requestedDates: [], countryEntry: false,
  }
  for (const step of [1, 2, 3, 'last'] as const) {
    const text = followUpSection({ ...context, step }, false)
    for (const rule of ['One question in the whole message', 'no invented deadline', 'no discount', 'Never write what the guide earns', 'silent for 1 day.']) expect(text).toContain(rule)
  }
  // An offer that stands only in our messages: no price from the country's entry beside it.
  expect(followUpSection({ ...context, step: 'last', countryEntry: true }, false)).toContain('as it stands in our own messages')
})
