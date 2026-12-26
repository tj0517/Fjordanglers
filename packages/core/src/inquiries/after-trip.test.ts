/**
 * FA-A.38 — the ready after-trip message, on the real local database with fake channels: what opens in the
 * reply box, and what sending it does to the after-trip contact.
 */
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import { DEFAULT_EMAIL_TEMPLATES } from '@fa/db/shared/email-templates/templates'
import { TRUSTPILOT_PROFILE_URL } from '@fa/db/shared/site'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import type { ChannelConfig } from '../channels/config'
import { sendCardReply } from '../messages/card-reply'
import { afterTripText, readAfterTripMessage, readReviewMessage } from './after-trip'
import { readInquiryCard } from './card'
import { addDays } from './care'
import { warsawToday } from './dates'

const db = createServiceClient()
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const TODAY = warsawToday()
const channels = (sms: Partial<ChannelConfig['sms']> = {}): ChannelConfig => ({
  email:     { from: 'FA <fa@example.invalid>', apiKey: undefined, isFaked: () => true, logFakeSend: () => {} },
  whatsapp:  { phoneNumberId: undefined, accessToken: undefined },
  instagram: { accessToken: undefined },
  sms:       { accountSid: 'ACtest-not-real', authToken: 'test-not-real', from: '+15005550006', isFaked: () => true, logFakeSend: () => {}, ...sms },
})

let cleanUp: (() => Promise<void>)[] = []
afterEach(async () => { for (const remove of cleanUp) await remove(); cleanUp = [] })

/** A trip that ended `endedAgo` days ago (negative: still ahead). An ended one is Completed, so that the daily job, which another file runs at the same time, leaves it alone. */
async function trip(endedAgo: number): Promise<string> {
  const { ids: [id], remove } = await createTestInquiries([{
    row: { angler_name: 'Jo Example', angler_phone: '+14155552671', status: endedAgo > 0 ? 'completed' : 'paid', stage_reached: 'deposit_paid', deposit_paid_at: '2026-01-10T10:00:00Z' },
  }])
  cleanUp.push(remove)
  const { error } = await db.rpc('care_confirm_dates', { p_inquiry_id: id, p_actor: STAFF, p_start: addDays(TODAY, -endedAgo - 3), p_end: addDays(TODAY, -endedAgo) })
  if (error != null) throw new Error(error.message)
  return id
}
const contactOf = async (id: string) => (await db.from('inquiry_care').select('after_trip_at, after_trip_by').eq('inquiry_id', id).single()).data
const typesOf = async (id: string) => ((await db.from('inquiry_events').select('type').eq('inquiry_id', id)).data ?? []).map(e => e.type)
const send = (id: string, body: string, afterTrip = true, channel: 'email' | 'sms' = 'email', config = channels()) => sendCardReply(db, {
  inquiryId: id, channel, draftId: randomUUID(), body, written: true, ...(afterTrip ? { afterTrip: true as const } : {}),
}, { kind: 'admin', id: STAFF }, config)

describe('the text', () => {
  const texts = DEFAULT_EMAIL_TEMPLATES.after_trip_message
  it('greets the client, names the guide, carries our Trustpilot profile and is signed', () => {
    const text = afterTripText(texts, { client: 'William Carter', guide: 'Jon Example' })
    expect(text).toMatch(/^Hi William,\n\n/)
    expect(text).toContain('on the water with Jon were')
    expect(text).toContain(`\n${TRUSTPILOT_PROFILE_URL}\n`)
    expect(text).toMatch(/\n\nTymon\nFjordAnglers$/)
  })
  it('without a guide the sentence still reads', () => {
    expect(afterTripText(texts, { client: 'William', guide: null })).toContain('I hope the days on the water were what you came for.')
  })
})

describe('when it opens', () => {
  it('only while the after-trip contact is due: not before the end, not once it is done', async () => {
    const [ahead, over] = [await trip(-5), await trip(2)]
    expect(await readAfterTripMessage(db, ahead)).toBeNull()
    expect(await readAfterTripMessage(db, over)).toContain('Hi Jo,')
    await db.rpc('care_mark_done', { p_inquiry_id: over, p_actor: STAFF, p_contact: 'after_trip' })
    expect(await readAfterTripMessage(db, over)).toBeNull()
  })
})

describe('for a click in "Ask for a review" (FA-A.41)', () => {
  const tick = (id: string) => db.rpc('care_mark_done', { p_inquiry_id: id, p_actor: STAFF, p_contact: 'after_trip' })

  it('also when the contact was ticked without the link; sending it then notes the link', async () => {
    const id = await trip(2)
    await tick(id)
    expect(await readAfterTripMessage(db, id)).toBeNull()
    const text = await readReviewMessage(db, id)
    expect(text).toContain(TRUSTPILOT_PROFILE_URL)
    const ticked = await contactOf(id)
    await send(id, text!)
    expect(await typesOf(id)).toContain('review.link_sent')
    expect(await contactOf(id)).toEqual(ticked)
  })

  it('RED: not before the end, not for a trip from before "Opieka", not after a full refund, not after a review', async () => {
    const [ahead, refunded, reviewed, pasted] = [await trip(-5), await trip(2), await trip(2), await trip(2)]
    const { ids: [old], remove } = await createTestInquiries([{ row: { status: 'completed', stage_reached: 'deposit_paid', deposit_paid_at: '2026-01-10T10:00:00Z', angler_name: 'Jo Example' } }])
    cleanUp.push(remove)
    for (const id of [old, refunded, reviewed, pasted]) expect(await readReviewMessage(db, id)).toContain('Hi Jo,')
    const quote = `After trip test ${randomUUID()}`
    cleanUp.unshift(async () => { await db.from('testimonials').delete().eq('quote', quote) })
    const writes = await Promise.all([
      db.from('inquiry_care').insert({ inquiry_id: old, predates_care: true }),
      db.from('inquiries').update({ deposit_amount_cents: 10000, deposit_currency: 'EUR', deposit_eur_rate: 1, deposit_eur_rate_at: '2026-01-08T10:00:00Z' }).eq('id', refunded),
      db.from('reviews').insert({ inquiry_id: reviewed, token: randomUUID(), submitted_at: new Date().toISOString() }),
      db.from('testimonials').insert({ quote, author_name: 'Jo', source: 'direct', is_active: false, inquiry_id: pasted }),
    ])
    const refund = await db.from('deposit_refunds').insert({ inquiry_id: refunded, amount_cents: 10000, currency: 'EUR', refunded_on: TODAY, marked_by: STAFF })
    expect([...writes, refund].map(w => w.error)).toEqual([null, null, null, null, null])
    for (const id of [ahead, old, refunded, reviewed, pasted, randomUUID()]) expect(await readReviewMessage(db, id)).toBeNull()
  })
})

describe('sending it', () => {
  it('ticks the contact with who and when, and the card says "Review link sent"', async () => {
    const id = await trip(2)
    await send(id, (await readAfterTripMessage(db, id))!)
    expect(await contactOf(id)).toEqual({ after_trip_at: expect.any(String), after_trip_by: STAFF })
    expect((await typesOf(id)).filter(t => t === 'review.link_sent' || t === 'trip.care_contact_done')).toHaveLength(2)
    expect((await readInquiryCard(id))?.reviewLinkSentAt).toEqual(expect.any(String))
  })

  it('with the link taken out: the contact is ticked, no "Review link sent" (tj 2026-12-25)', async () => {
    const id = await trip(2)
    await send(id, 'Thank you for fishing with us!')
    expect((await contactOf(id))?.after_trip_at).not.toBeNull()
    expect(await typesOf(id)).not.toContain('review.link_sent')
  })

  it('RED: an ordinary reply ticks nothing, even with the link in it', async () => {
    const id = await trip(2)
    await send(id, `Our profile: ${TRUSTPILOT_PROFILE_URL}`, false)
    expect((await contactOf(id))?.after_trip_at).toBeNull()
    expect(await typesOf(id)).not.toContain('review.link_sent')
  })

  it('RED: when the provider refuses it, nothing is ticked and no link is noted', async () => {
    const id = await trip(2)
    // Not faked and without settings that work: the call to Twilio fails.
    const realFetch = globalThis.fetch
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => (String(input instanceof Request ? input.url : input).includes('api.twilio.com')
      ? Promise.reject(new Error('refused')) : realFetch(input, init))) as typeof fetch
    try {
      await expect(send(id, `Thanks! ${TRUSTPILOT_PROFILE_URL}`, true, 'sms', channels({ isFaked: () => false }))).rejects.toThrow('Not sent')
    } finally { globalThis.fetch = realFetch }
    expect((await contactOf(id))?.after_trip_at).toBeNull()
    expect(await typesOf(id)).not.toContain('review.link_sent')
  })
})
