/**
 * FA-A.20 — inquiry phases, against the real local stack: the real webhook routes, actions and
 * database constraints. Only what exists outside this machine is replaced (a Next request, env
 * settings, the agent, e-mail, Stripe's client).
 *
 * Env and safety fuse: src/tests/setup.ts (local URL only). Every inquiry is created here under
 * the fixed prefix below and deleted in afterAll; the seed's rows are never touched.
 */

import crypto from 'crypto'
import { vi, describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import type { Database } from '@fa/db/database.types'
import { createServiceClient as db } from '@fa/db/server'
import { createAnonTestClient } from '@fa/db/testing/anon-client'

const h = vi.hoisted(() => ({
  sessionClient: null as unknown,
  signature:     '',
  linkMetadata:  {} as Record<string, string>,
  env: {
    NEXT_PUBLIC_APP_URL:    'https://test.example.com',
    AI_AUTO_REPLY_ENABLED:  false,
    RESEND_INBOUND_SECRET:  undefined as string | undefined,
    RESEND_API_KEY:         'test-resend',
    WHATSAPP_APP_SECRET:    'wa-secret',
    STRIPE_WEBHOOK_SECRET:  'whsec_test_faa20',
    CRON_SECRET:            'cron-secret',
  },
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'stripe-signature': h.signature }) }))
vi.mock('@/lib/env', () => ({ env: h.env }))
vi.mock('@fa/db/server', async importOriginal => ({
  ...(await importOriginal<typeof import('@fa/db/server')>()),
  createClient: async () => h.sessionClient,
}))
// The real signature check, no network: constructEvent is local arithmetic, creating a link is faked.
vi.mock('@fa/core/stripe/client', async () => {
  const { default: Stripe } = await import('stripe')
  const client = new Stripe('sk_test_not_used')
  Object.assign(client.products, { create: async () => ({ id: 'prod_faa20' }) })
  Object.assign(client.prices, { create: async () => ({ id: 'price_faa20' }) })
  Object.assign(client.paymentLinks, {
    create:   async (params: { metadata?: Record<string, string> }) => { h.linkMetadata = params.metadata ?? {}; return { id: 'plink_faa20', url: 'https://buy.stripe.test/faa20' } },
    retrieve: async () => ({ metadata: h.linkMetadata }),
  })
  // FA-A.40: no fee and no refunds here; without this the webhook would call api.stripe.com.
  Object.assign(client.checkout.sessions, { retrieve: async () => ({ payment_intent: null }) })
  return { createStripeClient: () => client }
})
vi.mock('@fa/core/ai/draft-deposit-link', () => ({ draftDepositLinkMessage: vi.fn().mockResolvedValue('Here is the link') }))
vi.mock('@fa/core/ai/auto-send', () => ({ autoSendReply: vi.fn().mockResolvedValue(null) }))
vi.mock('@/lib/email', () => ({
  sendDepositConfirmedAnglerEmail: vi.fn(),
  sendDepositConfirmedFaEmail:     vi.fn(),
  sendBookingConfirmedGuideEmail:  vi.fn(),
}))

import Stripe from 'stripe'
import { transition } from '@fa/core/inquiries/state'
import { recordPastLoss, recordPastPayment } from '@fa/core/inquiries/history'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { sendDepositConfirmedFaEmail } from '@/lib/email'
import { setDepositAmount, updateInquiryStatus } from '@/actions/inquiries'
import {
  bulkMatchUnmatchedMessages, createPaymentLink, markAsGuideOffer, markClientAccepted, markContactsExchanged,
  markOfferPresented, matchUnmatchedMessage,
} from '@/actions/messages'
import { POST as emailInbound } from '@/app/api/webhooks/email-inbound/route'
import { POST as whatsappInbound } from '@/app/api/webhooks/whatsapp/route'
import { POST as stripeDeposit } from '@/app/api/webhooks/stripe-deposit/route'
import { NextRequest } from 'next/server'
import { createCardLink, saveCardOffer } from '@fa/core/offers/card-offer'
import { createStripeClient } from '@fa/core/stripe/client'

type InquiryInsert = Database['public']['Tables']['inquiries']['Insert']

const PREFIX = 'a2000000-0000-4000-8000-'
const DATE = '2099-06-01'
const BEFORE_PAYMENT = ['new', 'qualifying', 'waiting_guide', 'offer_presented', 'awaiting_payment'] as const

const created: string[] = []
const queued: string[] = []
let adminId = ''

async function make(status: string, extra: Partial<InquiryInsert> = {}): Promise<{ id: string; email: string; phone: string }> {
  const n = String(created.length + 1).padStart(12, '0')
  const id = PREFIX + n
  const email = `faa20-${n}@test.invalid`
  const phone = `+4899${n.slice(-7)}`
  await db().from('inquiries').delete().eq('id', id)
  created.push(id)
  const { error } = await db().from('inquiries').insert({
    id, status, angler_name: 'FA-A.20 test', angler_email: email, angler_phone: phone, ...extra,
  })
  if (error != null) throw new Error(`insert ${status}: ${error.message}`)
  return { id, email, phone }
}
const postponed = (from: string): Partial<InquiryInsert> => ({ postponed_until: DATE, postponed_from: from })

async function row(id: string) {
  const { data } = await db().from('inquiries')
    .select('status, postponed_until, postponed_from, postponed_client_wrote_at, handed_over_at, handed_over_by, deposit_paid_at')
    .eq('id', id).single()
  return data!
}
async function events(id: string) {
  const { data } = await db().from('inquiry_events')
    .select('type, from_status, to_status, actor_kind, actor_id, source, channel, payload')
    .eq('inquiry_id', id).order('created_at')
  return data ?? []
}
const changes = async (id: string) => (await events(id)).filter(e => e.type === 'status.changed')

const sendEmail = (from: string, id: string) => emailInbound(new NextRequest('http://localhost/api/webhooks/email-inbound', {
  method: 'POST',
  body: JSON.stringify({ type: 'email.received', data: { email_id: id, from, to: ['leads@fjordanglers.com'], subject: 'Re: trip', text: 'Hello' } }),
}))

function sendWhatsapp(phone: string, id: string) {
  const body = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: 'e', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: {}, contacts: [],
      messages: [{ from: phone.slice(1), id, timestamp: '1797000000', type: 'text', text: { body: 'Hello' } }],
    } }] }],
  })
  return whatsappInbound(new Request('http://localhost/api/webhooks/whatsapp', {
    method: 'POST', body,
    headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', 'wa-secret').update(body).digest('hex') },
  }))
}

function payDeposit(inquiryId: string, sessionId: string) {
  const body = JSON.stringify({
    id: `evt_${sessionId}`, object: 'event', type: 'checkout.session.completed',
    data: { object: {
      id: sessionId, object: 'checkout.session', payment_status: 'paid', amount_total: 70000, currency: 'eur',
      metadata: { payment_type: 'inquiry_deposit', inquiry_id: inquiryId },
    } },
  })
  h.signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_test_faa20' })
  return stripeDeposit(new Request('http://localhost/api/webhooks/stripe-deposit', { method: 'POST', body }))
}

/** As Stripe sends it for a payment link: no metadata on the session, the link's id instead. */
function payThroughLink(sessionId: string) {
  const body = JSON.stringify({
    id: `evt_${sessionId}`, object: 'event', type: 'checkout.session.completed',
    data: { object: {
      id: sessionId, object: 'checkout.session', payment_status: 'paid', amount_total: 33000, currency: 'nzd',
      metadata: {}, payment_link: 'plink_faa20',
    } },
  })
  h.signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_test_faa20' })
  return stripeDeposit(new Request('http://localhost/api/webhooks/stripe-deposit', { method: 'POST', body }))
}

async function queueUnmatched(createdAt: string): Promise<string> {
  const { data, error } = await db().from('unmatched_messages')
    .insert({ source: 'whatsapp', from_identifier: '48000', sender_name: 'FA-A.20 test', content: 'Hello', raw_payload: {}, created_at: createdAt })
    .select('id').single()
  if (error != null) throw new Error(error.message)
  queued.push(data.id)
  return data.id
}

beforeAll(async () => {
  const client = createAnonTestClient()
  const { data, error } = await client.auth.signInWithPassword({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })
  if (error != null || data.user == null) throw new Error(`sign-in failed: ${error?.message}`)
  h.sessionClient = client
  adminId = data.user.id
})
afterAll(async () => {
  if (queued.length > 0) await db().from('unmatched_messages').delete().in('id', queued)
  const { error } = await db().from('inquiries').delete().in('id', created)
  if (error != null) throw new Error(`cleanup: ${error.message}`)
})
beforeEach(() => {
  vi.mocked(autoSendReply).mockClear()
  vi.mocked(sendDepositConfirmedFaEmail).mockClear()
  h.env.AI_AUTO_REPLY_ENABLED = false
  process.env.RESEND_DEV_FAKE = '1'
})

describe('the first message from the client: New → Collecting info (agent switched off)', () => {
  it('by e-mail, also when FA wrote first; the same message delivered twice changes the phase once', async () => {
    const { id, email } = await make('new')
    await db().from('messages').insert({
      inquiry_id: id, direction: 'outbound', channel: 'email', counterpart: 'angler', body: 'Hi', status: 'sent', drafted_by: 'admin',
    })

    expect((await sendEmail(email, `faa20-${id}`)).status).toBe(200)
    expect((await sendEmail(email, `faa20-${id}`)).status).toBe(200)

    expect((await row(id)).status).toBe('qualifying')
    const list = await changes(id)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ from_status: 'new', to_status: 'qualifying', actor_kind: 'system', source: 'webhook', channel: 'email' })
    expect(autoSendReply).not.toHaveBeenCalled()
  })

  it('by WhatsApp, text without media: the message is stored; the same one delivered twice changes the phase once', async () => {
    const { id, phone } = await make('new')

    expect((await sendWhatsapp(phone, `wamid-${id}`)).status).toBe(200)
    expect((await sendWhatsapp(phone, `wamid-${id}`)).status).toBe(200)

    const { data: stored } = await db().from('messages').select('body, channel, counterpart, media').eq('inquiry_id', id)
    expect(stored).toEqual([{ body: 'Hello', channel: 'whatsapp', counterpart: 'angler', media: [] }])
    expect((await row(id)).status).toBe('qualifying')
    const list = await changes(id)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ from_status: 'new', to_status: 'qualifying', actor_kind: 'system', source: 'webhook', channel: 'whatsapp' })
  })

  it('two messages at the same moment make one change', async () => {
    const { id, email, phone } = await make('new')
    await Promise.all([sendEmail(email, `faa20-race-${id}`), sendWhatsapp(phone, `wamid-race-${id}`)])
    expect((await row(id)).status).toBe('qualifying')
    expect(await changes(id)).toHaveLength(1)
  })

  it('matched by hand, one and several', async () => {
    const one = await make('new')
    expect(await matchUnmatchedMessage(await queueUnmatched('2026-12-01T10:00:00Z'), one.id)).toEqual({ success: true })
    expect((await row(one.id)).status).toBe('qualifying')
    expect((await changes(one.id))[0]).toMatchObject({ actor_kind: 'system', source: 'app', channel: 'whatsapp' })

    const many = await make('new')
    const ids = [await queueUnmatched('2026-12-02T10:00:00Z'), await queueUnmatched('2026-12-01T10:00:00Z')]
    expect(await bulkMatchUnmatchedMessages(ids, many.id)).toEqual({ success: true })
    expect((await row(many.id)).status).toBe('qualifying')
    expect(await changes(many.id)).toHaveLength(1)
  })

  it('does nothing in a later phase', async () => {
    const { id, email } = await make('waiting_guide')
    await sendEmail(email, `faa20-later-${id}`)
    expect((await row(id)).status).toBe('waiting_guide')
    expect(await changes(id)).toEqual([])
  })
})

describe('Postponed', () => {
  it.each(BEFORE_PAYMENT)('from %s: there with a date, back to the same phase, date and mark gone', async from => {
    const { id } = await make(from)
    const actor = { kind: 'admin' as const, id: adminId }

    await transition(db(), id, 'postponed', { actor, postponedUntil: DATE })
    expect(await row(id)).toMatchObject({ status: 'postponed', postponed_until: DATE, postponed_from: from })

    for (const other of BEFORE_PAYMENT.filter(s => s !== from)) {
      await expect(transition(db(), id, other, { actor })).rejects.toThrow('not an allowed transition')
    }
    await transition(db(), id, from, { actor })

    expect(await row(id)).toMatchObject({
      status: from, postponed_until: null, postponed_from: null, postponed_client_wrote_at: null,
    })
    expect((await changes(id)).map(e => [e.from_status, e.to_status])).toEqual([[from, 'postponed'], ['postponed', from]])
  })

  it.each([
    ['postponing without a date',  'waiting_guide', 'postponed', /return date is required/],
    ['a move outside the table',   'new',           'paid',      /new → paid is not an allowed transition/],
    ['postponing after payment',   'paid',          'postponed', /return date is required/],
  ] as const)('red proof: the old panel\'s action refuses %s — no write, no event', async (_name, from, to, message) => {
    const { id } = await make(from)
    const before = await row(id)

    const res = await updateInquiryStatus(id, to)

    expect(res).toEqual({ success: false, error: expect.stringMatching(message) })
    expect(await row(id)).toEqual(before)
    expect(await events(id)).toEqual([])
  })

  it.each(['e-mail', 'WhatsApp'])('a client message by %s leaves the phase and the date and sets the mark once', async channel => {
    const { id, email, phone } = await make('postponed', postponed('waiting_guide'))
    const write = (n: number) => channel === 'e-mail' ? sendEmail(email, `faa20-p${n}-${id}`) : sendWhatsapp(phone, `wamid-p${n}-${id}`)

    await write(1)
    const first = await row(id)
    await write(2)

    expect(first).toMatchObject({ status: 'postponed', postponed_until: DATE, postponed_from: 'waiting_guide' })
    expect(first.postponed_client_wrote_at).not.toBeNull()
    expect(await row(id)).toEqual(first)
    const list = await events(id)
    expect(list.filter(e => e.type === 'inquiry.client_wrote_while_postponed')).toHaveLength(1)
    expect(list.filter(e => e.type === 'status.changed')).toEqual([])
  })

  it('a deposit paid while postponed from Awaiting payment: back there, then Paid, both in the history', async () => {
    const { id } = await make('postponed', postponed('awaiting_payment'))

    expect((await payDeposit(id, `cs_${id}`)).status).toBe(200)
    expect((await payDeposit(id, `cs_${id}`)).status).toBe(200)

    const after = await row(id)
    expect(after).toMatchObject({ status: 'paid', postponed_until: null, postponed_from: null })
    expect(after.deposit_paid_at).not.toBeNull()
    expect((await changes(id)).map(e => [e.from_status, e.to_status]))
      .toEqual([['postponed', 'awaiting_payment'], ['awaiting_payment', 'paid']])
    expect(sendDepositConfirmedFaEmail).toHaveBeenCalledTimes(1)
  })

  it.each(BEFORE_PAYMENT.filter(from => from !== 'awaiting_payment'))('a deposit paid while postponed from %s: straight to Paid, once, no return date (FA-A.23)', async from => {
    const { id } = await make('postponed', { ...postponed(from), postponed_client_wrote_at: '2026-12-01T10:00:00Z' })

    expect((await payDeposit(id, `cs_other_${id}`)).status).toBe(200)
    expect((await payDeposit(id, `cs_other_${id}`)).status).toBe(200)

    const after = await row(id)
    expect(after).toMatchObject({ status: 'paid', postponed_until: null, postponed_from: null, postponed_client_wrote_at: null })
    expect(after.deposit_paid_at).not.toBeNull()
    expect((await events(id)).map(e => [e.type, e.from_status, e.to_status]).sort()).toEqual([
      ['payment.received', null, null], ['status.changed', 'postponed', 'paid'],
    ])
  })

  it.each(BEFORE_PAYMENT)('red proof: a manual move from Postponed (from %s) to Paid is still refused', async from => {
    const { id } = await make('postponed', postponed(from))
    const before = await row(id)
    await expect(transition(db(), id, 'paid', { actor: { kind: 'admin', id: adminId } })).rejects.toThrow('not an allowed transition')
    expect(await updateInquiryStatus(id, 'paid')).toMatchObject({ success: false })
    expect(await row(id)).toEqual(before)
    expect(await events(id)).toEqual([])
  })

  it('a past payment or a past loss recorded on a postponed inquiry clears the date', async () => {
    const actor = { kind: 'admin' as const, id: adminId }
    const pay = await make('postponed', postponed('qualifying'))
    await recordPastPayment(db(), pay.id, { paidOn: '2026-11-01', amountCents: 70000, currency: 'EUR', finalStatus: 'paid', actor },
      { fetchEurRateOn: async () => 1, deactivatePaymentLink: async () => {} })
    expect(await row(pay.id)).toMatchObject({ status: 'paid', postponed_until: null, postponed_from: null })

    const loss = await make('postponed', postponed('qualifying'))
    await recordPastLoss(db(), loss.id, { lostOn: '2026-11-01', lostReasonCode: 'price', actor })
    expect(await row(loss.id)).toMatchObject({ status: 'lost', postponed_until: null, postponed_from: null })
  })
})

describe('Paid, the handover tick, Completed', () => {
  it('the button sets the tick with person and time; the phase stays Paid', async () => {
    const { id } = await make('paid')

    const results = await Promise.all([markContactsExchanged(id, null), markContactsExchanged(id, null)])

    expect(results.filter(r => r.success)).toHaveLength(1)
    const after = await row(id)
    expect(after).toMatchObject({ status: 'paid', handed_over_by: adminId })
    expect(after.handed_over_at).not.toBeNull()
    expect((await events(id)).map(e => [e.type, e.actor_kind, e.actor_id])).toEqual([['contacts.exchanged', 'admin', adminId]])
  })

  it.each([
    ['Paid → Completed without the tick', 'paid'],
    ['a row that still holds handed_over goes to Completed like Paid', 'handed_over'],
  ])('%s', async (_name, status) => {
    const { id } = await make(status)
    expect(await updateInquiryStatus(id, 'completed')).toEqual({ success: true })
    expect(await row(id)).toMatchObject({ status: 'completed', handed_over_at: null })
  })

  it('the tick is refused before payment, and nothing is written', async () => {
    const { id } = await make('awaiting_payment')
    expect(await markContactsExchanged(id, null)).toMatchObject({ success: false, error: expect.stringMatching(/not paid yet/) })
    expect(await row(id)).toMatchObject({ handed_over_at: null, handed_over_by: null })
    expect(await events(id)).toEqual([])
  })
})

describe('the whole path: inquiry → offer → deposit → trip', () => {
  it('reaches Paid through a signed Stripe webhook, then Completed', async () => {
    const { id, email } = await make('new')
    await sendEmail(email, `faa20-path-${id}`)
    expect(await updateInquiryStatus(id, 'waiting_guide')).toEqual({ success: true })

    const offer = await markAsGuideOffer(id, { options: [{ label: '3 days', priceCents: 300000, currency: 'EUR' }] })
    expect(offer).toMatchObject({ success: true })
    expect(await markOfferPresented(offer.offerId!)).toEqual({ success: true })
    expect((await row(id)).status).toBe('offer_presented')
    const { data: option } = await db().from('offer_options').select('id').eq('offer_id', offer.offerId!).single()
    expect(await markClientAccepted(offer.offerId!, option!.id)).toEqual({ success: true })

    expect(await setDepositAmount(id, 70000)).toMatchObject({ success: true })
    expect(await createPaymentLink(id, { name: 'Deposit', description: 'Trip deposit' })).toMatchObject({ success: true, url: 'https://buy.stripe.test/faa20' })
    expect((await row(id)).status).toBe('awaiting_payment')

    expect((await payDeposit(id, `cs_path_${id}`)).status).toBe(200)
    expect((await payDeposit(id, `cs_path_${id}`)).status).toBe(200)
    expect((await row(id)).deposit_paid_at).not.toBeNull()
    expect(sendDepositConfirmedFaEmail).toHaveBeenCalledTimes(1)
    expect(await updateInquiryStatus(id, 'completed')).toEqual({ success: true })

    expect((await changes(id)).map(e => [e.from_status, e.to_status, e.actor_kind])).toEqual([
      ['new', 'qualifying', 'system'],
      ['qualifying', 'waiting_guide', 'admin'],
      ['waiting_guide', 'offer_presented', 'admin'],
      ['offer_presented', 'awaiting_payment', 'admin'],
      ['awaiting_payment', 'paid', expect.any(String)],
      ['paid', 'completed', 'admin'],
    ])
  })
})

describe('FA-A.26: a link created on the new panel\'s card', () => {
  it('is paid through the signed webhook and moves the inquiry to Paid', async () => {
    const { id } = await make('qualifying', { party_size: 2, trip_country: 'New Zealand' })
    const { data: guide } = await db().from('guides').insert({ full_name: 'FA-A.26 webhook guide', country: 'New Zealand', languages: [], fish_expertise: [] }).select('id').single()
    try {
      const actor = { kind: 'admin' as const, id: adminId }
      const funnel = { readAiFacts: false, fetchEurRateOn: async () => 1.8 }
      const offerId = await saveCardOffer(db(), {
        inquiryId: id, expectedOfferId: null, isNew: true, guideId: guide!.id, entryId: null,
        typedPrice: { text: '1100', currency: 'NZD', label: 'Full day' }, anglers: 2, days: 1,
        dateFrom: '2099-02-10', dateTo: null, clientPrice: null,
      }, actor, { fetchEurRateOn: async () => 1.8, switchOffLink: async () => {}, funnel })
      expect(await createCardLink(db(), { inquiryId: id, offerId, actor }, { stripe: createStripeClient('sk_test_not_used'), siteUrl: 'http://localhost', funnel }))
        .toMatchObject({ success: true, url: 'https://buy.stripe.test/faa20' })
      expect(h.linkMetadata).toEqual({ inquiry_id: id, payment_type: 'inquiry_deposit' })
      expect((await row(id)).status).toBe('awaiting_payment')

      expect((await payThroughLink(`cs_faa26_${id}`)).status).toBe(200)
      expect((await row(id))).toMatchObject({ status: 'paid', deposit_paid_at: expect.any(String) })
      // As a set: steps written within the same moment may share their time.
      expect((await changes(id)).map(e => `${e.from_status}→${e.to_status}`).sort()).toEqual([
        'awaiting_payment→paid', 'offer_presented→awaiting_payment', 'qualifying→offer_presented',
      ])
    } finally {
      await db().from('offers').delete().eq('inquiry_id', id)
      await db().from('guides').delete().eq('id', guide!.id)
    }
  })
})

describe('offer-sla digest', () => {
  it('counts an inquiry waiting for an offer, not a postponed or a paid one', async () => {
    const { GET } = await import('@/app/api/cron/offer-sla/route')
    const overdue = async () => {
      const res = await GET(new NextRequest('http://localhost/api/cron/offer-sla', { headers: { authorization: 'Bearer cron-secret' } }))
      return ((await res.json()) as { overdue: number }).overdue
    }
    const old = { created_at: '2026-01-01T00:00:00Z' }
    const before = await overdue()
    await make('postponed', { ...postponed('qualifying'), ...old })
    await make('paid', old)
    await make('handed_over', old)
    expect(await overdue()).toBe(before)
    await make('qualifying', old)
    expect(await overdue()).toBe(before + 1)
  })
})

