/**
 * FA-A.24 — a reply from the inquiry card, on the real local database, with fake channels: Resend and
 * Twilio are never called (a fetch spy fails the test if anything leaves the machine), the model is a
 * stand-in that echoes what it was asked.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import type { ChannelConfig } from '../channels/config'
import { smsAdapter, SmsRefusedError, usCanadaNumber } from '../channels/sms'
import { phoneSmsOption } from '../channels/phone-sms'
import { CardReplyError, CardSendInput, cardSmsOption, draftCardReply, sendCardReply } from './card-reply'
import { sendMessage } from './send'

const db = createServiceClient()
const ADMIN = { kind: 'admin' as const, id: '00000000-0000-4000-8000-0000000a2400' }

/** Fake Twilio and Resend: all settings present, nothing really sent. */
const channels = (sms: Partial<ChannelConfig['sms']> = {}): ChannelConfig => ({
  email:     { from: 'FA <fa@example.invalid>', apiKey: undefined, isFaked: () => true, logFakeSend: () => {} },
  whatsapp:  { phoneNumberId: undefined, accessToken: undefined },
  instagram: { accessToken: undefined },
  sms:       { accountSid: 'ACtest-not-real', authToken: 'test-not-real', from: '+15005550006', isFaked: () => true, logFakeSend: () => {}, ...sms },
})

let prompts: string[] = []
const complete = async (prompt: string) => {
  prompts.push(prompt)
  return prompt.includes('=== SMS ===') ? '<email>Hi Jo, 2 anglers: 1,400 NZD. Which dates suit you?</email>' : '<email>Hi Jo,\n\nThank you…\n\nTymon</email>'
}

/** Calls to a provider (Twilio, Resend, Anthropic) fail and are counted; the local database is reached as usual. */
const realFetch = globalThis.fetch
const PROVIDERS = /^https:\/\/api\.(twilio|resend|anthropic)\.com\//
const providerCalls = vi.fn()
let fetchSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  prompts = []
  providerCalls.mockClear()
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!PROVIDERS.test(url)) return realFetch(input, init)
    providerCalls(url)
    return Promise.reject(new Error('a provider was called'))
  })
})
let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => {
  fetchSpy.mockRestore()
  for (const remove of cleanUp) await remove()
  cleanUp = []
})
afterAll(() => vi.restoreAllMocks())

async function inquiry(phone: string | null): Promise<string> {
  const { ids, remove } = await createTestInquiries([{ row: { angler_name: 'Jo Test', angler_phone: phone, message: 'Two of us, March?' } }])
  cleanUp.push(remove)
  return ids[0]
}

async function stored(id: string) {
  const { data: messages } = await db.from('messages').select('id, channel, status, body').eq('inquiry_id', id).order('created_at')
  const { data: events } = await db.from('inquiry_events').select('type, channel, message_id').eq('inquiry_id', id).eq('type', 'message.sent')
  return { messages: messages ?? [], events: events ?? [] }
}

describe('RED: SMS only to +1 — refused in @fa/core, before any provider call', () => {
  it.each(['+48601234567', '+447700900123', '15551234567', '5551234567', '+1 555 012 3456', '+1555'])('%s is not a USA/Canada number', raw => {
    expect(usCanadaNumber(raw)).toBeNull()
  })
  it.each([['+1 (415) 555-2671', '+14155552671'], ['+16045550100', '+16045550100']])('%s is', (raw, e164) => {
    expect(usCanadaNumber(raw)).toBe(e164)
  })

  it('the adapter refuses a Polish number and calls nothing', async () => {
    await expect(smsAdapter.send({ to: '+48601234567', body: 'hi' }, channels().sms)).rejects.toBeInstanceOf(SmsRefusedError)
    expect(providerCalls).not.toHaveBeenCalled()
  })

  it('sendMessage refuses it too, even when it is not faked, and stores nothing', async () => {
    const id = await inquiry('+48601234567')
    await expect(sendMessage(db, {
      inquiryId: id, channel: 'sms', counterpart: 'angler', to: '+48601234567', body: 'hi', draftedBy: 'admin', actor: ADMIN,
    }, channels({ isFaked: () => false }))).rejects.toThrow('only to numbers saved with +1')
    expect(providerCalls).not.toHaveBeenCalled()
    expect((await stored(id)).messages).toEqual([])
  })

  it('a card reply by SMS to a non-+1 client is refused and its draft stays a draft', async () => {
    const id = await inquiry('+48601234567')
    const { data: draft } = await db.from('messages').insert({
      inquiry_id: id, channel: 'sms', direction: 'outbound', counterpart: 'angler', body: 'hi', status: 'draft', drafted_by: 'agent',
    }).select('id').single()
    await expect(sendCardReply(db, { inquiryId: id, channel: 'sms', draftId: draft!.id, body: 'hi' }, ADMIN, channels()))
      .rejects.toMatchObject({ name: 'SmsRefusedError', reason: 'not_us_canada' })
    expect((await stored(id)).messages.map(m => m.status)).toEqual(['draft'])
    expect(providerCalls).not.toHaveBeenCalled()
  })

  it('without Twilio settings SMS is "not configured"', async () => {
    const id = await inquiry('+14155552671')
    await expect(draftCardReply(db, { inquiryId: id, channel: 'sms', hint: '' }, { channels: channels({ accountSid: undefined }), apiKey: undefined, complete }))
      .rejects.toMatchObject({ reason: 'not_configured' })
  })
})

describe('Generate draft', () => {
  it('passes the hint; SMS mode asks for a short text, e-mail does not', async () => {
    const id = await inquiry('+14155552671')
    const sms = await draftCardReply(db, { inquiryId: id, channel: 'sms', hint: 'give the price for 2, ask about dates' }, { channels: channels(), apiKey: undefined, complete })
    const email = await draftCardReply(db, { inquiryId: id, channel: 'email', hint: '' }, { channels: channels(), apiKey: undefined, complete })
    expect(prompts[0]).toContain('=== SMS ===')
    expect(prompts[0]).toContain('give the price for 2, ask about dates')
    expect(prompts[1]).not.toContain('=== SMS ===')
    expect(prompts[1]).not.toContain('WHAT THIS REPLY SHOULD DO')
    expect(sms.text).toBe('Hi Jo, 2 anglers: 1,400 NZD. Which dates suit you?')
    const rows = (await stored(id)).messages
    expect(rows.map(m => `${m.channel}:${m.status}`).sort()).toEqual(['email:draft', 'sms:draft'])
    expect(rows.find(m => m.id === email.draftId)?.channel).toBe('email')
  })
})

describe('Send (fake channels): the message and its event are stored', () => {
  it.each(['email', 'sms'] as const)('%s', async channel => {
    const id = await inquiry('+14155552671')
    const { draftId } = await draftCardReply(db, { inquiryId: id, channel, hint: '' }, { channels: channels(), apiKey: undefined, complete })
    const { messageId } = await sendCardReply(db, { inquiryId: id, channel, draftId, body: 'Edited by tj' }, ADMIN, channels())
    const { messages, events } = await stored(id)
    expect(messages).toEqual([{ id: messageId, channel, status: 'sent', body: 'Edited by tj' }])
    expect(events).toEqual([{ type: 'message.sent', channel, message_id: messageId }])
    expect(providerCalls).not.toHaveBeenCalled()
  })

  it('RED: two fast sends of the same draft → one message sent, one event; the second is refused', async () => {
    const id = await inquiry('+14155552671')
    const { draftId } = await draftCardReply(db, { inquiryId: id, channel: 'email', hint: '' }, { channels: channels(), apiKey: undefined, complete })
    const send = () => sendCardReply(db, { inquiryId: id, channel: 'email', draftId, body: 'Once' }, ADMIN, channels())
    const results = await Promise.allSettled([send(), send()])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const refused = results.find(r => r.status === 'rejected') as PromiseRejectedResult
    expect(refused.reason).toBeInstanceOf(CardReplyError)
    expect(refused.reason.message).toContain('sent already')
    const { messages, events } = await stored(id)
    expect(messages.filter(m => m.status === 'sent')).toHaveLength(1)
    expect(messages).toHaveLength(1)
    expect(events).toHaveLength(1)
  })

  it('a provider failure keeps the text as a new draft to send again', async () => {
    const id = await inquiry('+14155552671')
    const { draftId } = await draftCardReply(db, { inquiryId: id, channel: 'sms', hint: '' }, { channels: channels(), apiKey: undefined, complete })
    const real = channels({ isFaked: () => false })   // fetch rejects: Twilio "fails"
    const error = await sendCardReply(db, { inquiryId: id, channel: 'sms', draftId, body: 'Keep me' }, ADMIN, real).catch(e => e)
    expect(error).toBeInstanceOf(CardReplyError)
    expect(error.draftId).not.toBeNull()
    const rows = (await stored(id)).messages
    expect(rows.map(m => `${m.status}:${m.body}`).sort()).toEqual(['draft:Keep me', 'failed:Keep me'])
    const again = await sendCardReply(db, { inquiryId: id, channel: 'sms', draftId: error.draftId, body: 'Keep me' }, ADMIN, channels())
    expect(again.messageId).toBe(error.draftId)
  })
})

describe('a reply typed without a draft (FA-A.38)', () => {
  const typed = (id: string, over: object = {}) => ({ inquiryId: id, channel: 'email' as const, draftId: randomUUID(), body: 'My own words', written: true as const, ...over })
  const who = async (id: string) => (await db.from('messages').select('id, status, body, drafted_by').eq('inquiry_id', id)).data

  it.each(['email', 'sms'] as const)('%s: goes out and is stored as written by a person', async channel => {
    const id = await inquiry('+14155552671')
    const input = typed(id, { channel })
    expect(await sendCardReply(db, input, ADMIN, channels())).toEqual({ messageId: input.draftId })
    expect(await who(id)).toEqual([{ id: input.draftId, status: 'sent', body: 'My own words', drafted_by: 'admin' }])
    const { events } = await stored(id)
    expect(events).toEqual([{ type: 'message.sent', channel, message_id: input.draftId }])
    expect(providerCalls).not.toHaveBeenCalled()
  })

  it('RED: two quick clicks → one message, one event; a third click later is refused too', async () => {
    const id = await inquiry('+14155552671')
    const send = () => sendCardReply(db, typedOnce, ADMIN, channels())
    const typedOnce = typed(id)
    const results = await Promise.allSettled([send(), send()])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    await expect(send()).rejects.toThrow('This message was sent already.')
    const { messages, events } = await stored(id)
    expect(messages).toHaveLength(1)
    expect(events).toHaveLength(1)
  })

  it('RED: an id that is no stored draft goes nowhere unless the text is typed; another inquiry\'s message is not touched', async () => {
    const [id, other] = [await inquiry(null), await inquiry(null)]
    await expect(sendCardReply(db, { ...typed(id), written: undefined }, ADMIN, channels())).rejects.toBeInstanceOf(CardReplyError)
    const theirs = typed(other, { body: 'Theirs' })
    await sendCardReply(db, theirs, ADMIN, channels())
    await expect(sendCardReply(db, typed(id, { draftId: theirs.draftId }), ADMIN, channels())).rejects.toBeInstanceOf(CardReplyError)
    expect(await who(id)).toEqual([])
    expect((await who(other))?.map(m => m.body)).toEqual(['Theirs'])
  })

  it('a provider failure keeps the text, still as written by a person', async () => {
    const id = await inquiry('+14155552671')
    const error = await sendCardReply(db, typed(id, { channel: 'sms' }), ADMIN, channels({ isFaked: () => false })).catch(e => e)
    expect(error).toBeInstanceOf(CardReplyError)
    await sendCardReply(db, typed(id, { channel: 'sms', draftId: error.draftId }), ADMIN, channels())
    expect((await who(id))?.map(m => `${m.status}:${m.drafted_by}`).sort()).toEqual(['failed:admin', 'sent:admin'])
  })
})

describe('cardSmsOption — what the card may offer for SMS', () => {
  it('+1 with Twilio settings → ok; +48, no phone, no settings → the reason; no inquiry → null', async () => {
    const us = await inquiry('+1 415 555 0142')
    const pl = await inquiry('+48 601 234 567')
    const none = await inquiry(null)
    expect(await cardSmsOption(db, us, channels())).toEqual({ ok: true })
    expect(await cardSmsOption(db, pl, channels())).toEqual({ ok: false, reason: 'not_us_canada', text: 'SMS goes only to numbers saved with +1 (USA/Canada).' })
    expect(await cardSmsOption(db, none, channels())).toEqual({ ok: false, reason: 'no_phone', text: 'The client has no phone number.' })
    expect(await cardSmsOption(db, us, channels({ authToken: undefined }))).toEqual({ ok: false, reason: 'not_configured', text: 'SMS is not set up yet (no Twilio account).' })
    expect(await cardSmsOption(db, 'a2400000-0000-4000-8000-00000000dead', channels())).toBeNull()
    expect(providerCalls).not.toHaveBeenCalled()
  })
})

describe('SMS from my phone (FA-A.46)', () => {
  const NO_TWILIO = { accountSid: undefined, authToken: undefined, from: undefined }
  const byPhone = (id: string, over: object = {}) => ({ inquiryId: id, channel: 'sms' as const, draftId: randomUUID(), body: 'Hi Jo & Sam,\n10–12 Feb is free 🎣', written: true as const, fromPhone: true as const, ...over })
  const rows = async (id: string) => (await db.from('messages').select('id, channel, status, body, drafted_by, direction, counterpart, external_id').eq('inquiry_id', id)).data
  const sentEvents = async (id: string) => (await db.from('inquiry_events').select('actor_id, channel, message_id, payload').eq('inquiry_id', id).eq('type', 'message.sent')).data
  /** The database, except that no event can be written. */
  const withoutEvents = new Proxy(db, { get: (real, key) => key !== 'from' ? Reflect.get(real, key) : (table: string) =>
    table !== 'inquiry_events' ? real.from(table as 'messages') : { insert: () => { const refused = { data: null, error: { message: 'no events today' } }; return Object.assign(Promise.resolve(refused), { select: () => ({ single: async () => refused, maybeSingle: async () => refused }) }) } } })

  it('without Twilio and to a number that is not +1: saved as sent by us, marked by hand, no provider called', async () => {
    const send = vi.spyOn(smsAdapter, 'send')
    const id = await inquiry('+48 601 234 567')
    const input = byPhone(id)
    expect(await sendCardReply(db, input, ADMIN, channels(NO_TWILIO))).toEqual({ messageId: input.draftId })
    expect(await rows(id)).toEqual([{ id: input.draftId, channel: 'sms', status: 'sent', body: input.body, drafted_by: 'admin', direction: 'outbound', counterpart: 'angler', external_id: null }])
    expect(await sentEvents(id)).toEqual([{ actor_id: ADMIN.id, channel: 'sms', message_id: input.draftId, payload: { drafted_by: 'admin', by_hand: true } }])
    expect(send).not.toHaveBeenCalled()
    expect(providerCalls).not.toHaveBeenCalled()
    send.mockRestore()
  })

  it('RED: a double click gives one message and one event; a click after a lost answer too, but another text is refused', async () => {
    const id = await inquiry('+48 601 234 567')
    const input = byPhone(id)
    const send = (over: object = {}) => sendCardReply(db, { ...input, ...over }, ADMIN, channels(NO_TWILIO))
    await Promise.allSettled([send(), send()])
    expect(await send()).toEqual({ messageId: input.draftId })
    await expect(send({ body: 'Something else' })).rejects.toThrow('sent already')
    expect(await rows(id)).toHaveLength(1)
    expect(await sentEvents(id)).toHaveLength(1)
  })

  it('RED: a message Twilio sent is not taken for one saved by hand', async () => {
    const id = await inquiry('+14155552671')
    const input = byPhone(id)
    await sendCardReply(db, { ...input, fromPhone: undefined }, ADMIN, channels())
    await expect(sendCardReply(db, input, ADMIN, channels())).rejects.toThrow('sent already')
  })

  it('a generated draft: a short SMS, sent from the phone as the AI\'s draft', async () => {
    const id = await inquiry('+48 601 234 567')
    const { draftId, text } = await draftCardReply(db, { inquiryId: id, channel: 'sms', hint: '', fromPhone: true }, { channels: channels(NO_TWILIO), apiKey: 'test', complete })
    expect(prompts[0]).toContain('=== SMS ===')
    await sendCardReply(db, { inquiryId: id, channel: 'sms', draftId, body: text, fromPhone: true }, ADMIN, channels(NO_TWILIO))
    expect((await rows(id))?.map(m => [m.status, m.drafted_by])).toEqual([['sent', 'agent']])
  })

  it.each([[null, /no phone number/], ['601 234 567', /saved with \+/], ['1 415 555 0142', /saved with \+/], ['+12', /saved with \+/]])('RED: the number %s is refused, nothing stored', async (phone, message) => {
    const id = await inquiry(phone)
    await expect(sendCardReply(db, byPhone(id), ADMIN, channels())).rejects.toThrow(message)
    expect(await rows(id)).toEqual([])
  })

  it('RED: the event cannot be written → not sent; the text is a draft again and the next click saves it', async () => {
    const id = await inquiry('+48 601 234 567')
    const input = byPhone(id)
    const error = await sendCardReply(withoutEvents, input, ADMIN, channels(NO_TWILIO)).catch(e => e)
    expect(error).toBeInstanceOf(CardReplyError)
    expect([error.message, error.draftId]).toEqual(['Not saved, so Messages was not opened. Please try again.', input.draftId])
    expect((await rows(id))?.map(m => m.status)).toEqual(['draft'])
    expect(await sentEvents(id)).toEqual([])
    await sendCardReply(db, input, ADMIN, channels(NO_TWILIO))
    expect((await rows(id))?.map(m => m.status)).toEqual(['sent'])
    expect(await sentEvents(id)).toHaveLength(1)
  })

  it('RED: files, an e-mail "from my phone" and a text over 1,600 characters do not pass the schema', () => {
    const input = byPhone(randomUUID())
    expect(CardSendInput.safeParse(input).success).toBe(true)
    for (const bad of [{ attachmentPaths: ['a/b/c.jpg'] }, { offerFileId: randomUUID() }, { channel: 'email' }, { body: 'x'.repeat(1601) }]) {
      expect(CardSendInput.safeParse({ ...input, ...bad }).success).toBe(false)
    }
  })

  it('reads numbers as people save them', () => {
    expect(['+44 (0)7911 123456', '+64 21 123 4567', ' +1 (415) 555-0142 '].map(n => phoneSmsOption(n))).toEqual(['+447911123456', '+64211234567', '+14155550142'].map(number => ({ ok: true, number })))
  })
})
