/**
 * FA-A.21 — every path that stores a message, with the real routes, actions and database; fake are the
 * model, e-mail, Stripe's client, the guide's WhatsApp send and Next's after(), which is a queue run by
 * flushAfter(). Env and safety fuse: src/tests/setup.ts (local URL only). Rows go in afterAll.
 */

import crypto from 'crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Database } from '@fa/db/database.types'
import { createServiceClient as db } from '@fa/db/server'
import { createAnonTestClient } from '@fa/db/testing/anon-client'
import { afterQueue, flushAfter, resetAfterQueue } from '../inquiries/__tests__/after-queue'

const h = vi.hoisted(() => ({
  sessionClient: null as unknown,
  signature:     '',
  create:        vi.fn(),
  autoSend:      vi.fn(),
  env: {
    NEXT_PUBLIC_APP_URL:   'https://test.example.com',
    AI_AUTO_REPLY_ENABLED: false,
    AI_PHASE_ENABLED:      true,
    ANTHROPIC_API_KEY:     'test',
    RESEND_INBOUND_SECRET: undefined as string | undefined,
    RESEND_API_KEY:        'test-resend',
    FA_FROM_EMAIL:         'contact@fjordanglers.com',
    FA_EMAIL:              'contact@fjordanglers.com',
    WHATSAPP_APP_SECRET:   'wa-secret',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_faa21',
    CRON_SECRET:           'cron-secret',
  },
}))

// By path: only @fa/core depends on the SDK, so its bare name does not resolve here and the mock would not apply.
vi.mock('../../../../../../packages/core/node_modules/@anthropic-ai/sdk', () => ({ default: class { messages = { create: h.create } } }))
vi.mock('next/server', async orig => ({
  ...(await orig<typeof import('next/server')>()),
  after: (await import('../inquiries/__tests__/after-queue')).afterMock,
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'stripe-signature': h.signature }) }))
vi.mock('@/lib/env', () => ({ env: h.env }))
vi.mock('@/lib/app-url', () => ({ getAppUrl: async () => 'https://test.example.com' }))
vi.mock('@/lib/fx', async orig => ({ ...(await orig<typeof import('@/lib/fx')>()), fetchEurRate: async () => 1 }))
vi.mock('@fa/core/eur-rate', () => ({ fetchEurRateOn: async () => null }))
vi.mock('@/lib/push/guide-request-push', () => ({ notifyGuideOfNewRequest: vi.fn() }))
vi.mock('@fa/db/server', async orig => ({
  ...(await orig<typeof import('@fa/db/server')>()),
  createClient: async () => h.sessionClient,
}))
vi.mock('@fa/core/stripe/client', async () => {
  const { default: Stripe } = await import('stripe')
  const client = new Stripe('sk_test_not_used')
  Object.assign(client.products, { create: async () => ({ id: 'prod_faa21' }) })
  Object.assign(client.prices, { create: async () => ({ id: 'price_faa21' }) })
  Object.assign(client.paymentLinks, { create: async () => ({ id: 'plink_faa21', url: 'https://buy.stripe.test/faa21' }) })
  // FA-A.40: no fee and no refunds here; without this the webhook would call api.stripe.com.
  Object.assign(client.checkout.sessions, { retrieve: async () => ({ payment_intent: null }) })
  return { createStripeClient: () => client }
})
vi.mock('@fa/core/ai/draft-deposit-link', () => ({ draftDepositLinkMessage: async () => 'Here is the link' }))
vi.mock('@fa/core/ai/inquiry-agent', () => ({ classifyInquiry: async () => {} }))
vi.mock('@fa/core/ai/auto-send', () => ({ autoSendReply: h.autoSend }))
vi.mock('@/lib/email', () => ({
  sendInquiryReceivedFaEmail:      vi.fn(),
  sendInquiryReceivedAnglerEmail:  vi.fn(),
  sendDepositConfirmedAnglerEmail: vi.fn(),
  sendDepositConfirmedFaEmail:     vi.fn(),
  sendBookingConfirmedGuideEmail:  vi.fn(),
}))

import Stripe from 'stripe'
import { NextRequest } from 'next/server'
import { sendGuideRequest } from '@/actions/guide-requests'
import { setDepositAmount, updateInquiryStatus } from '@/actions/inquiries'
import {
  bulkMatchUnmatchedMessages, createPaymentLink, markAsGuideOffer, markClientAccepted, markOfferPresented,
  matchUnmatchedMessage, sendMessageFromThread,
} from '@/actions/messages'
import { GET as cron } from '@/app/api/cron/inquiry-ai/route'
import { POST as form } from '@/app/api/inquiries/route'
import { POST as emailInbound } from '@/app/api/webhooks/email-inbound/route'
import { POST as stripeDeposit } from '@/app/api/webhooks/stripe-deposit/route'
import { POST as whatsappInbound } from '@/app/api/webhooks/whatsapp/route'

type InquiryInsert = Database['public']['Tables']['inquiries']['Insert']

const PREFIX = 'a2110000-0000-4000-8000-'
const GUIDE = 'a2110000-0000-4000-9000-00000000000a'
const GUIDE_PHONE = '+64219990021'
const FORM_EMAIL = 'faa21-form@example.com'
const created: string[] = []
const queued: string[] = []
let offerPage = ''

async function make(status: string, extra: Partial<InquiryInsert> = {}) {
  const n = String(created.length + 1).padStart(12, '0')
  const id = PREFIX + n
  const email = `faa21-${n}@example.com`
  const phone = `+4898${n.slice(-7)}`
  await db().from('inquiries').delete().eq('id', id)
  created.push(id)
  const { error } = await db().from('inquiries').insert({ id, status, angler_name: 'FA-A.21 test', angler_email: email, angler_phone: phone, ...extra })
  if (error != null) throw new Error(error.message)
  return { id, email, phone }
}
const status = async (id: string) => (await db().from('inquiries').select('status').eq('id', id).single()).data!.status
const stored = async (id: string) => (await db().from('messages').select('id').eq('inquiry_id', id).neq('status', 'draft')).data!.length
const summary = async (id: string) => (await db().from('inquiry_ai_summaries').select('headline, started_run').eq('inquiry_id', id).maybeSingle()).data
const changes = async (id: string) => (await db().from('inquiry_events').select('from_status, to_status, actor_kind, payload')
  .eq('inquiry_id', id).eq('type', 'status.changed').order('created_at')).data!
const facts = (e: { payload: unknown }) => (e.payload as { facts?: Record<string, unknown> }).facts

const reply = (over: Record<string, unknown> = {}) => ({
  stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 },
  content: [{ type: 'text', text: JSON.stringify({
    phase: 'keep', evidence: null, reason: 'powód', lost_reason_code: null, return_date: null, offer: null,
    summary: { headline: 'Chce 2 dni', agreed: [], missing: [], next_step: null, whose_move: 'us' },
    trip: { country: 'Iceland', region: null, party_size: 2, days: 2 }, ...over,
  }) }],
})

let mail = 0
const email = (data: Record<string, unknown>) => emailInbound(new NextRequest('http://localhost/api/webhooks/email-inbound', {
  method: 'POST',
  body: JSON.stringify({ type: 'email.received', data: { email_id: `faa21-mail-${process.pid}-${++mail}`, subject: 'Re: trip', text: 'Hello', ...data } }),
}))
const fromClient = (address: string, more: Record<string, unknown> = {}) => email({ from: address, to: ['leads@fjordanglers.com'], ...more })

function whatsapp(phone: string, ids: string[]) {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'e', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: {}, contacts: [],
    messages: ids.map(id => ({ from: phone.slice(1), id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Hello' } })),
  } }] }] })
  return whatsappInbound(new Request('http://localhost/api/webhooks/whatsapp', {
    method: 'POST', body,
    headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', 'wa-secret').update(body).digest('hex') },
  }))
}
const sendForm = (over: Record<string, unknown> = {}) => form(new NextRequest('http://localhost/api/inquiries', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    experience_page_id: offerPage, angler_name: 'Test', angler_email: FORM_EMAIL, requested_dates: ['2099-06-01'],
    party_size: 2, message: 'Two days please', form_elapsed_ms: 60_000, ...over,
  }),
}))
async function unmatched() {
  const { data, error } = await db().from('unmatched_messages')
    .insert({ source: 'whatsapp', from_identifier: '48000', sender_name: 'FA-A.21 test', content: 'Hello', raw_payload: {} }).select('id').single()
  if (error != null) throw new Error(error.message)
  queued.push(data.id)
  return data.id
}
function payDeposit(id: string) {
  const body = JSON.stringify({
    id: `evt_${id}`, object: 'event', type: 'checkout.session.completed',
    data: { object: {
      id: `cs_${id}`, object: 'checkout.session', payment_status: 'paid', amount_total: 70000, currency: 'eur',
      metadata: { payment_type: 'inquiry_deposit', inquiry_id: id },
    } },
  })
  h.signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_test_faa21' })
  return stripeDeposit(new Request('http://localhost/api/webhooks/stripe-deposit', { method: 'POST', body }))
}
const clearForms = () => db().from('inquiries').delete().eq('angler_email', FORM_EMAIL)

beforeAll(async () => {
  const client = createAnonTestClient()
  const { error } = await client.auth.signInWithPassword({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })
  if (error != null) throw new Error(error.message)
  h.sessionClient = client
  const { data } = await db().from('experience_pages').select('id').limit(1).single()
  offerPage = data!.id
  await clearForms()
  await db().from('guides').delete().eq('id', GUIDE)
  const guide = await db().from('guides').insert({ id: GUIDE, full_name: 'FA-A.21 Guide', country: 'Iceland', slug: 'faa21-guide', invite_email: 'faa21-guide@example.com' })
  const contact = await db().from('guide_contacts').insert({ guide_id: GUIDE, phone_e164: GUIDE_PHONE })
  if (guide.error != null || contact.error != null) throw new Error((guide.error ?? contact.error)!.message)
})
afterAll(async () => {
  await db().from('unmatched_messages').delete().in('id', queued)
  await clearForms()
  await db().from('inquiries').delete().in('id', created)
  await db().from('guides').delete().eq('id', GUIDE)
})
beforeEach(async () => {
  resetAfterQueue()
  h.create.mockReset().mockImplementation(async () => reply())
  h.autoSend.mockReset().mockResolvedValue(null)
  h.env.AI_PHASE_ENABLED = true
  h.env.AI_AUTO_REPLY_ENABLED = false
  process.env.RESEND_DEV_FAKE = '1'
  for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => {})
})

/** Each returns the inquiry that got the message. */
const PATHS: [string, () => Promise<string>][] = [
  ['the form', async () => {
    await clearForms()
    const res = await sendForm()
    expect(res.status).toBe(201)
    return ((await res.json()) as { id: string }).id
  }],
  ['an e-mail from the client', async () => {
    const i = await make('qualifying')
    expect((await fromClient(i.email)).status).toBe(200)
    return i.id
  }],
  ['the copy of an e-mail we sent', async () => {
    const i = await make('qualifying')
    expect((await email({ from: 'contact@fjordanglers.com', to: [i.email] })).status).toBe(200)
    return i.id
  }],
  ['WhatsApp from the client, three messages in one delivery', async () => {
    const i = await make('qualifying')
    expect((await whatsapp(i.phone, [1, 2, 3].map(n => `wamid-a21-${n}-${i.id}`))).status).toBe(200)
    return i.id
  }],
  ['WhatsApp from the guide', async () => {
    const i = await make('waiting_guide', { assigned_guide_id: GUIDE })
    expect((await whatsapp(GUIDE_PHONE, [`wamid-a21-g-${i.id}`])).status).toBe(200)
    expect(await stored(i.id)).toBe(1)
    await db().from('inquiries').update({ assigned_guide_id: null }).eq('id', i.id)
    return i.id
  }],
  ['sending from the app', async () => {
    const i = await make('qualifying')
    expect(await sendMessageFromThread(i.id, { channel: 'email', counterpart: 'angler', body: 'Hi' })).toEqual({ success: true })
    return i.id
  }],
  ['matching one message', async () => {
    const i = await make('qualifying')
    expect(await matchUnmatchedMessage(await unmatched(), i.id)).toEqual({ success: true })
    return i.id
  }],
  ['matching several at once', async () => {
    const i = await make('qualifying')
    expect(await bulkMatchUnmatchedMessages([await unmatched(), await unmatched()], i.id)).toEqual({ success: true })
    return i.id
  }],
]

describe('every path that stores a message', () => {
  it.each(PATHS)('%s: one pass, and only after the response', async (_name, run) => {
    const id = await run()
    expect(h.create).not.toHaveBeenCalled()
    await flushAfter()
    expect(h.create).toHaveBeenCalledTimes(1)
    expect(await summary(id)).toEqual({ headline: 'Chce 2 dni', started_run: 1 })
  })

  it.each(PATHS)('%s, switch off: no model call, nothing scheduled, the new table untouched', async (_name, run) => {
    h.env.AI_PHASE_ENABLED = false
    const id = await run()
    expect(afterQueue).toHaveLength(0)
    expect(h.create).not.toHaveBeenCalled()
    expect(await summary(id)).toBeNull()
  })

  it.each(PATHS)('%s, model down: the path succeeds, message and phase stay', async (_name, run) => {
    h.create.mockReset().mockRejectedValue(new Error('timeout'))
    const id = await run()
    const before = await status(id)
    await flushAfter()
    expect(await status(id)).toBe(before)
    expect(await summary(id)).toEqual({ headline: null, started_run: 1 })
  })

  it('the same e-mail delivered twice: one message, one pass, one change', async () => {
    const i = await make('qualifying')
    h.create.mockImplementation(async () => reply({ phase: 'lost', evidence: 'm1' }))
    const once = { email_id: `faa21-twice-${i.id}` }
    for (let n = 0; n < 2; n++) expect((await fromClient(i.email, once)).status).toBe(200)
    await flushAfter()
    expect(await stored(i.id)).toBe(1)
    expect(h.create).toHaveBeenCalledTimes(1)
    expect(await changes(i.id)).toHaveLength(1)
  })

  it('a draft and a repeated form start nothing', async () => {
    await clearForms()
    await sendForm()
    await flushAfter()
    h.create.mockClear()
    const repeat = ((await (await sendForm()).json()) as { id: string }).id
    const robot = ((await (await sendForm({ trip_notes_extra: 'x' })).json()) as { id: string }).id
    await flushAfter()
    expect(h.create).not.toHaveBeenCalled()
    expect([await summary(repeat), await summary(robot)]).toEqual([null, null])
  })
})

describe('with the auto-reply on', () => {
  it.each(['form', 'e-mail'])('%s: the reply comes first, on the same phase as before; then one pass', async path => {
    h.env.AI_AUTO_REPLY_ENABLED = true
    const order: string[] = []
    let phaseSeen = ''
    h.autoSend.mockImplementation(async ({ inquiryId }: { inquiryId: string }) => { order.push('reply'); phaseSeen = await status(inquiryId); return null })
    h.create.mockImplementation(async () => { order.push('pass'); return reply({ phase: 'lost', evidence: 'm1' }) })
    if (path === 'form') { await clearForms(); await sendForm() } else await fromClient((await make('new')).email)
    await flushAfter()
    expect(order).toEqual(['reply', 'pass'])
    expect(phaseSeen).toBe(path === 'form' ? 'new' : 'qualifying')
  })
})

describe('a request to a guide from the panel', () => {
  it.each([[true, 'waiting_guide'], [false, 'qualifying']])('switch %s: the inquiry is in %s, the model is not called', async (on, want) => {
    h.env.AI_PHASE_ENABLED = on
    const { id } = await make('qualifying', { message: 'Two days' })
    expect(await sendGuideRequest(id, GUIDE)).toMatchObject({ success: true })
    expect(await status(id)).toBe(want)
    expect(h.create).not.toHaveBeenCalled()
  })
})

describe('the trip data in the event of a phase change', () => {
  it('a person, the AI and the Stripe webhook each write what is known', async () => {
    const { id, email: address } = await make('waiting_guide', { party_size: 4, trip_country: 'Norway', trip_length: '4-7' })
    await email({ from: 'contact@fjordanglers.com', to: [address], text: 'The week costs 3 000 EUR' })
    h.create.mockImplementation(async () => reply({ phase: 'offer_presented', evidence: 'm1', offer: { message: 'm1', price_quote: '3 000 EUR', total_amount: 3000, currency: 'EUR' } }))
    await flushAfter()
    await updateInquiryStatus(id, 'awaiting_payment')
    await payDeposit(id)

    const known = {
      // The AI read the thread after the form was sent, so its reading is the newer one.
      location: 'Iceland', party_size: 2, trip_days: 2, trip_length: '2-3',
      value_cents: 300000, value_currency: 'EUR', value_source: 'message', value_eur_rate: 1,
    }
    const list = await changes(id)
    expect(list.map(e => [e.to_status, e.actor_kind])).toEqual([['offer_presented', 'agent'], ['awaiting_payment', 'admin'], ['paid', 'system']])
    for (const e of list) expect(facts(e)).toEqual(known)
  })

  it('an offer in the system wins over a message; nothing known still changes the phase; switch off leaves the AI\'s facts out', async () => {
    const { id, email: address } = await make('waiting_guide')
    await email({ from: 'contact@fjordanglers.com', to: [address], text: 'It is 900 EUR' })
    h.create.mockImplementation(async () => reply({ offer: { message: 'm1', price_quote: '900 EUR', total_amount: 900, currency: 'EUR' } }))
    await flushAfter()
    h.env.AI_PHASE_ENABLED = false
    await updateInquiryStatus(id, 'qualifying')
    h.env.AI_PHASE_ENABLED = true
    await updateInquiryStatus(id, 'waiting_guide')
    await markAsGuideOffer(id, { options: [{ label: '2 days', priceCents: 100000, currency: 'ISK' }] })
    await updateInquiryStatus(id, 'offer_presented')

    const [off, on, offer] = (await changes(id)).map(facts)
    expect(off).toEqual({ party_size: expect.any(Number) })
    expect(on).toMatchObject({ location: 'Iceland', value_cents: 90000, value_source: 'message' })
    // No rate could be read: the value is written without one.
    expect(offer).toMatchObject({ value_cents: 100000, value_currency: 'ISK', value_source: 'offer' })
    expect(offer).not.toHaveProperty('value_eur_rate')
  })
})

describe('inquiry → offer → deposit', () => {
  it.each([true, false])('reaches Paid through the signed webhook with the switch %s', async on => {
    h.env.AI_PHASE_ENABLED = on
    await clearForms()
    const { id } = (await (await sendForm()).json()) as { id: string }
    await fromClient(FORM_EMAIL)
    await flushAfter()
    expect(await sendGuideRequest(id, GUIDE)).toMatchObject({ success: true })
    if (!on) await updateInquiryStatus(id, 'waiting_guide')

    const offer = await markAsGuideOffer(id, { options: [{ label: '2 days', priceCents: 300000, currency: 'EUR' }] })
    await sendMessageFromThread(id, { channel: 'email', counterpart: 'angler', body: 'Two days for 3000 EUR' })
    await flushAfter()
    expect(await markOfferPresented(offer.offerId!)).toEqual({ success: true })
    const { data: option } = await db().from('offer_options').select('id').eq('offer_id', offer.offerId!).single()
    expect(await markClientAccepted(offer.offerId!, option!.id)).toEqual({ success: true })
    expect(await setDepositAmount(id, 70000)).toMatchObject({ success: true })
    expect(await createPaymentLink(id, { name: 'Deposit', description: 'Trip deposit' })).toMatchObject({ success: true })
    // The message with the link: the model wrongly takes it for a new offer.
    h.create.mockImplementation(async () => reply({ phase: 'offer_presented', evidence: 'm3', offer: { message: 'm3', price_quote: '700 EUR', total_amount: 700, currency: 'EUR' } }))
    await sendMessageFromThread(id, { channel: 'email', counterpart: 'angler', body: 'Please pay 700 EUR here' })
    await flushAfter()
    expect(await status(id)).toBe('awaiting_payment')

    expect((await payDeposit(id)).status).toBe(200)
    expect((await payDeposit(id)).status).toBe(200)
    // Each step names the one before it, so the order holds even when the computer's clock steps back (WSL).
    expect((await changes(id)).map(e => `${e.from_status} → ${e.to_status}`).sort()).toEqual([
      'awaiting_payment → paid', 'new → qualifying', 'offer_presented → awaiting_payment', 'qualifying → waiting_guide', 'waiting_guide → offer_presented',
    ])
    expect(h.create).toHaveBeenCalledTimes(on ? 4 : 0)
    if (!on) expect(await summary(id)).toBeNull()
  })
})

describe('/api/cron/inquiry-ai', () => {
  const call = (token = 'cron-secret') => cron(new NextRequest('http://localhost/api/cron/inquiry-ai', { headers: { authorization: `Bearer ${token}` } }))
  it('refuses a wrong secret; with the switch off answers without reading anything', async () => {
    expect((await call('wrong')).status).toBe(401)
    h.env.AI_PHASE_ENABLED = false
    const rpc = vi.spyOn(db().constructor.prototype as { rpc: () => unknown }, 'rpc')
    expect(await (await call()).json()).toEqual({ enabled: false })
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockRestore()
    expect(h.create).not.toHaveBeenCalled()
  })
})
