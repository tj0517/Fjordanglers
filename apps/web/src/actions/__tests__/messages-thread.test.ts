/**
 * FA-1.12 unit tests for messages thread server actions and sendMessage utility.
 *
 * All tests are pure — no network, no external services.
 * Supabase and channel adapters are mocked; fake DB clients track inserts.
 */

import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@fa/core/inquiries/state', async importOriginal => ({
  ...(await importOriginal<typeof import('@fa/core/inquiries/state')>()),
  transition:  vi.fn().mockResolvedValue(undefined),
  TransitionError: class TransitionError extends Error {},
}))

vi.mock('@fa/db/server', () => ({
  createClient:        vi.fn(),
  createServiceClient: vi.fn(),
}))

vi.mock('@fa/core/stripe/client', () => ({
  createStripeClient: () => ({
    products:     { create: vi.fn() },
    prices:       { create: vi.fn() },
    paymentLinks: { create: vi.fn(), update: vi.fn() },
  }),
}))

vi.mock('@fa/core/ai/draft-deposit-link', () => ({
  draftDepositLinkMessage:     vi.fn().mockResolvedValue('Here is your link.'),
  buildStripeProductName:      vi.fn().mockReturnValue('Test Trip · 1 person'),
  buildStripeProductDescription: vi.fn().mockReturnValue('FjordAnglers booking & curation fee.'),
  AMOUNT_PLACEHOLDER:          '{{DEPOSIT_AMOUNT}}',
  LINK_PLACEHOLDER:            '{{PAYMENT_LINK}}',
  DraftDepositLinkError:       class DraftDepositLinkError extends Error {},
}))

vi.mock('@fa/core/ai/knowledge', () => ({
  loadKnowledge: vi.fn().mockResolvedValue({
    instructions: { id: 'k1', kind: 'instructions', country: null, guide_id: null, title: 'Instructions', body: 'Be helpful.' },
    entries:  [],
    usedIds:  [],
  }),
}))

vi.mock('@fa/core/inquiries/experience-lookup', () => ({
  getInquiryExperience: vi.fn().mockResolvedValue(null),
  tripTitleOf:          vi.fn().mockReturnValue('Test trip'),
  TRIP_TITLE_FALLBACK:  'Your trip',
  GUIDE_NAME_FALLBACK:  'Your guide',
}))

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_APP_URL:    'https://test.example.com',
    ANTHROPIC_API_KEY:      'sk-test',
    SUPABASE_SERVICE_ROLE_KEY: 'test-key',
    NEXT_PUBLIC_SUPABASE_URL:  'https://test.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    STRIPE_SECRET_KEY:      'sk_test_1234',
    STRIPE_WEBHOOK_SECRET:  'whsec_test',
    RESEND_API_KEY:         'test-resend',
    RESEND_INBOUND_SECRET:  'test-secret',
  },
}))

vi.mock('@/lib/email', () => ({
  sendDepositLinkAnglerEmail:   vi.fn(),
  sendInquiryMessageAnglerEmail: vi.fn(),
  sendDepositConfirmedAnglerEmail: vi.fn(),
  sendDepositConfirmedFaEmail:  vi.fn(),
  sendBookingConfirmedGuideEmail: vi.fn(),
}))

vi.mock('@fa/core/channels/email', () => ({
  emailAdapter: {
    canSendFreeform: (_lastInboundAt: Date | null) => true,
    send: vi.fn().mockResolvedValue({ externalId: 'ext-test-123', threadKey: '<test@mail.fjordanglers.com>' }),
    parseInbound: vi.fn().mockReturnValue(null),
  },
}))

vi.mock('@fa/core/messages/email-thread', () => ({
  NO_THREAD: { subject: null, adopted: false, inReplyTo: null, references: [] },
  loadEmailThread: vi.fn(async () => ({ subject: null, adopted: false, inReplyTo: null, references: [] })),
  setEmailThreadSubject: vi.fn(async () => {}),
}))

vi.mock('@fa/core/channels/whatsapp', () => ({
  whatsappAdapter: {
    canSendFreeform: vi.fn().mockReturnValue(true),
    send: vi.fn().mockResolvedValue({ externalId: 'wa-ext-test', threadKey: '+48123456789' }),
    parseInbound: vi.fn().mockReturnValue(null),
  },
}))

vi.mock('@fa/core/channels/instagram', () => ({
  instagramAdapter: {
    enabled: false,
    canSendFreeform: vi.fn().mockReturnValue(false),
    send: vi.fn().mockRejectedValue(new Error('[instagram-adapter] Instagram channel is not configured.')),
    parseInbound: vi.fn().mockReturnValue(null),
  },
}))

import { channelConfig } from '@/lib/core-deps'
import { createClient, createServiceClient } from '@fa/db/server'
import { UnauthorizedError } from '@fa/db/auth/guards'

// ─── Mock helpers ─────────────────────────────────────────────────────────────

function mockNoSession() {
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>)
}

function mockAdmin(userId = 'user-admin-1') {
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { role: 'admin' }, error: null }),
        }),
      }),
    }),
  } as unknown as Awaited<ReturnType<typeof createClient>>)
}

beforeEach(() => {
  vi.clearAllMocks()
})

// ─── messages.ts — markAsGuideOffer ───────────────────────────────────────────

describe('markAsGuideOffer', () => {
  it('rejects empty options without touching the DB', async () => {
    mockAdmin()
    vi.mocked(createServiceClient).mockReturnValue({} as ReturnType<typeof createServiceClient>)

    const { markAsGuideOffer } = await import('@/actions/messages')
    const result = await markAsGuideOffer('msg-1', { options: [] })

    expect(result).toEqual({ success: false, error: 'At least one option is required' })
  })

  it('throws UnauthorizedError when there is no session', async () => {
    mockNoSession()
    const { markAsGuideOffer } = await import('@/actions/messages')
    await expect(markAsGuideOffer('msg-1', { options: [{ label: 'A', priceCents: 100, currency: 'eur' }] }))
      .rejects.toBeInstanceOf(UnauthorizedError)
  })
})

// ─── messages.ts — markClientAccepted ────────────────────────────────────────

describe('markClientAccepted — option from wrong offer', () => {
  it('returns error when optionId does not belong to offerId', async () => {
    mockAdmin()
    vi.mocked(createServiceClient).mockReturnValue({
      from: (table: string) => {
        if (table === 'offer_options') {
          return {
            select: () => ({
              eq: () => ({
                // Second .eq() — returns null (option not in this offer)
                eq: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
          }
        }
        return { select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }) }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { markClientAccepted } = await import('@/actions/messages')
    const result = await markClientAccepted('offer-A', 'option-from-offer-B')
    expect(result).toEqual({ success: false, error: 'Option not found or does not belong to this offer' })
  })
})

// ─── sendMessage — 1 row + exactly 1 event (to angler) ───────────────────────

describe('sendMessage', () => {
  it('inserts exactly 1 messages row and emits exactly 1 event for an angler message', async () => {
    const inserts: { table: string; row: Record<string, unknown> }[] = []
    let updateCalled = 0

    const fakeClient = {
      from(table: string) {
        return {
          insert(row: Record<string, unknown>) {
            inserts.push({ table, row })
            return {
              select: () => ({
                single: async () => ({ data: { id: `${table}-row-1` }, error: null }),
              }),
            }
          },
          update(_data: Record<string, unknown>) {
            updateCalled++
            return { eq: () => ({ error: null }) }
          },
          select(_cols: string, _opts?: unknown) {
            return {
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    neq: () => ({ count: 0, error: null }),
                  }),
                }),
              }),
            }
          },
        }
      },
    }

    const { sendMessage } = await import('@fa/core/messages/send')
    const result = await sendMessage(fakeClient as unknown as Parameters<typeof sendMessage>[0], {
      inquiryId:   'inq-1',
      channel:     'email',
      counterpart: 'angler',
      to:          'angler@example.com',
      body:        'Hello angler',
      draftedBy:   'admin',
      actor:       { kind: 'admin', id: 'user-1' },
    }, channelConfig)

    // 1 messages insert
    const messageInserts = inserts.filter(i => i.table === 'messages')
    expect(messageInserts).toHaveLength(1)
    expect(messageInserts[0].row).toMatchObject({
      inquiry_id: 'inq-1', direction: 'outbound', counterpart: 'angler', status: 'queued',
    })

    // exactly 1 inquiry_events insert (message.sent only — no guide.contacted for angler)
    const eventInserts = inserts.filter(i => i.table === 'inquiry_events')
    expect(eventInserts).toHaveLength(1)
    expect(eventInserts[0].row).toMatchObject({ inquiry_id: 'inq-1', type: 'message.sent' })

    // update called (status queued → sent)
    expect(updateCalled).toBeGreaterThanOrEqual(1)

    expect(result.messageId).toBe('messages-row-1')
  })

  it('emits guide.contacted on first outbound message to a guide', async () => {
    const inserts: { table: string; row: Record<string, unknown> }[] = []

    const fakeClient = {
      from(table: string) {
        return {
          insert(row: Record<string, unknown>) {
            inserts.push({ table, row })
            return {
              select: () => ({
                single: async () => ({ data: { id: `${table}-row-1` }, error: null }),
              }),
            }
          },
          update(_data: Record<string, unknown>) {
            return { eq: () => ({ error: null }) }
          },
          select(_cols: string, opts?: { count?: string; head?: boolean }) {
            if (opts?.count === 'exact') {
              // count of prior outbound guide messages = 0 (first one)
              return {
                eq: () => ({
                  eq: () => ({
                    eq: () => ({
                      neq: () => ({ count: 0, error: null }),
                    }),
                  }),
                }),
              }
            }
            return { eq: () => ({ single: async () => ({ data: null, error: null }) }) }
          },
        }
      },
    }

    const { sendMessage } = await import('@fa/core/messages/send')
    await sendMessage(fakeClient as unknown as Parameters<typeof sendMessage>[0], {
      inquiryId:    'inq-1',
      channel:      'email',
      counterpart:  'guide',
      to:           'guide@example.com',
      body:         'Hello guide',
      draftedBy:    'admin',
      actor:        { kind: 'admin', id: 'user-1' },
      counterpartId: 'guide-1',
    }, channelConfig)

    const eventTypes = inserts.filter(i => i.table === 'inquiry_events').map(i => i.row.type)
    expect(eventTypes).toContain('message.sent')
    expect(eventTypes).toContain('guide.contacted')
    expect(eventTypes).toHaveLength(2)
  })
})

// ─── FA-1.29: markClientAccepted does NOT transition to awaiting_payment ──────

/** A query builder where every call chains and every ending resolves to `result`. */
function chain(result: { data: unknown; error: unknown }) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'order', 'limit', 'update', 'insert']) q[m] = () => q
  q.single      = async () => result
  q.maybeSingle = async () => result
  q.then        = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
  return q
}

describe('markClientAccepted — FA-1.29 D1: no awaiting_payment transition', () => {
  it('succeeds on a presented offer without ever calling transition()', async () => {
    mockAdmin()
    const rows: Record<string, unknown> = {
      offer_options:  { id: 'opt-1', offer_id: 'off-1' },
      offers:         { id: 'off-1', inquiry_id: 'inq-1', status: 'presented' },
      inquiries:      { id: 'inq-1', status: 'offer_presented', deposit_payment_link_id: null },
      inquiry_events: { id: 'evt-1' },
    }
    vi.mocked(createServiceClient).mockReturnValue({
      from: (table: string) => chain({ data: rows[table], error: null }),
    } as unknown as ReturnType<typeof createServiceClient>)

    const { transition } = await import('@fa/core/inquiries/state')
    const { markClientAccepted } = await import('@/actions/messages')
    const result = await markClientAccepted('off-1', 'opt-1')

    expect(result.success).toBe(true)
    expect(vi.mocked(transition)).not.toHaveBeenCalled()
    expect(vi.mocked(transition)).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'awaiting_payment',
      expect.anything(),
    )
  })
})

// ─── FA-1.29: createPaymentLink ───────────────────────────────────────────────

import { stripe } from '@/lib/core-deps'
import { draftDepositLinkMessage } from '@fa/core/ai/draft-deposit-link'

const PRODUCT = { name: 'Salmon week — 12 Jun · 2 people', description: 'Booking fee, edited by the admin.' }

/** An update that succeeds when awaited directly after `.eq()`. */
function updated() {
  const chain: Record<string, unknown> = { error: null }
  for (const step of ['eq', 'is', 'select']) chain[step] = () => chain
  chain.maybeSingle = async () => ({ data: { id: 'inq-1' }, error: null })
  return chain
}

/** Fake rpc that returns a successful claim (won=true) for claim_inquiry_deposit_link. */
function claimedRpc() {
  return (_fn: string, _args?: unknown) =>
    Promise.resolve({ data: [{ won: true as boolean, active_url: '' }], error: null })
}

describe('createPaymentLink — FA-1.29', () => {
  it('returns error when deposit_amount_cents is null, no Stripe call', async () => {
    mockAdmin()
    vi.mocked(createServiceClient).mockReturnValue({
      from() {
        return {
          select: () => ({
            eq: () => ({ single: async () => ({ data: { id: 'inq-1', deposit_amount_cents: null, deposit_currency: null, deposit_payment_link_id: null, deposit_payment_link_url: null }, error: null }) }),
          }),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-1', PRODUCT)

    expect(result).toEqual({ success: false, error: expect.stringContaining('Deposit amount not set') })
    expect(vi.mocked(stripe.paymentLinks.create)).not.toHaveBeenCalled()
  })

  it('idempotency: same amount/currency returns existing link without creating a new one', async () => {
    mockAdmin()
    const existingLinkId  = 'plink_existing'
    const existingLinkUrl = 'https://buy.stripe.com/existing'
    vi.mocked(createServiceClient).mockReturnValue({
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-1', angler_name: 'Alice', angler_email: 'a@x.com', party_size: 2,
                    deposit_amount_cents: 20000, deposit_currency: 'EUR',
                    deposit_payment_link_id: existingLinkId,
                    deposit_payment_link_url: existingLinkUrl,
                  }, error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'inquiry_events') {
          // Return event with matching link_id, amount_cents, currency
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { payload: { link_id: existingLinkId, amount_cents: 20000, currency: 'EUR' } },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }
        }
        return { select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }) }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-1', PRODUCT)

    expect(result).toEqual({ success: true, url: existingLinkUrl })
    expect(vi.mocked(stripe.paymentLinks.create)).not.toHaveBeenCalled()
  })

  it('amount changed: deactivates old link and creates a new one', async () => {
    mockAdmin()
    const oldLinkId = 'plink_old'
    vi.mocked(stripe.products.create).mockResolvedValue({ id: 'prod_new' } as never)
    vi.mocked(stripe.prices.create).mockResolvedValue({ id: 'price_new' } as never)
    vi.mocked(stripe.paymentLinks.create).mockResolvedValue({ id: 'plink_new', url: 'https://buy.stripe.com/new' } as never)
    vi.mocked(stripe.paymentLinks.update).mockResolvedValue({} as never)

    vi.mocked(createServiceClient).mockReturnValue({
      rpc: claimedRpc(),
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-1', angler_name: 'Bob', angler_email: 'b@x.com', party_size: 1,
                    deposit_amount_cents: 25000, deposit_currency: 'EUR',
                    deposit_payment_link_id: oldLinkId,
                    deposit_payment_link_url: 'https://buy.stripe.com/old',
                  }, error: null,
                }),
              }),
            }),
            update: () => updated(),
          }
        }
        if (table === 'inquiry_events') {
          // Event has different amount (old 20000 vs new 25000)
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { payload: { link_id: oldLinkId, amount_cents: 20000, currency: 'EUR' } },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
            insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'evt-2' }, error: null }) }) }),
          }
        }
        // messages insert + inquiry_events insert
        return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-x' }, error: null }) }) }),
          update: () => updated(),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-1', PRODUCT)

    expect(result).toMatchObject({ success: true, url: 'https://buy.stripe.com/new' })
    expect(vi.mocked(stripe.paymentLinks.update)).toHaveBeenCalledWith(oldLinkId, { active: false })
    expect(vi.mocked(stripe.paymentLinks.create)).toHaveBeenCalledTimes(1)
  })

  it('ISK: passes deposit_amount_cents directly to Stripe unit_amount (no ÷100)', async () => {
    mockAdmin()
    vi.mocked(stripe.products.create).mockResolvedValue({ id: 'prod_isk' } as never)
    vi.mocked(stripe.prices.create).mockResolvedValue({ id: 'price_isk' } as never)
    vi.mocked(stripe.paymentLinks.create).mockResolvedValue({ id: 'plink_isk', url: 'https://buy.stripe.com/isk' } as never)

    vi.mocked(createServiceClient).mockReturnValue({
      rpc: claimedRpc(),
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-isk', angler_name: 'Gunnar', angler_email: 'g@is.is', party_size: 2,
                    deposit_amount_cents: 50000,  // 500 ISK stored as 50000 (×100)
                    deposit_currency: 'ISK',
                    deposit_payment_link_id: null,
                    deposit_payment_link_url: null,
                  }, error: null,
                }),
              }),
            }),
            update: () => updated(),
          }
        }
        return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-x' }, error: null }) }) }),
          update: () => updated(),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    await createPaymentLink('inq-isk', PRODUCT)

    expect(vi.mocked(stripe.prices.create)).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'isk', unit_amount: 50000, product: 'prod_isk' }),
    )
  })

  it('FA-1.30: product.create called with name/description, price.create uses that product id', async () => {
    mockAdmin()
    vi.mocked(stripe.products.create).mockResolvedValue({ id: 'prod_named' } as never)
    vi.mocked(stripe.prices.create).mockResolvedValue({ id: 'price_named' } as never)
    vi.mocked(stripe.paymentLinks.create).mockResolvedValue({ id: 'plink_named', url: 'https://buy.stripe.com/named' } as never)

    vi.mocked(createServiceClient).mockReturnValue({
      rpc: claimedRpc(),
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-new', angler_name: 'Gunnar', angler_email: 'g@is.is', party_size: 2,
                    deposit_amount_cents: 30000, deposit_currency: 'EUR',
                    deposit_payment_link_id: null, deposit_payment_link_url: null,
                  }, error: null,
                }),
              }),
            }),
            update: () => updated(),
          }
        }
        return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-y' }, error: null }) }) }),
          update: () => updated(),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-new', PRODUCT)

    expect(result).toMatchObject({ success: true, url: 'https://buy.stripe.com/named' })
    // product.create must be called with name and description
    expect(vi.mocked(stripe.products.create)).toHaveBeenCalledWith({
      name:        PRODUCT.name,
      description: PRODUCT.description,
      metadata:    { inquiry_id: 'inq-new' },
    })
    // price.create must reference the product id, not product_data
    expect(vi.mocked(stripe.prices.create)).toHaveBeenCalledWith(
      expect.objectContaining({ product: 'prod_named', currency: 'eur', unit_amount: 30000 }),
    )
  })

  it('FA-1.30: same-amount reuse — no products.create, no prices.create, no AI draft call', async () => {
    mockAdmin()
    const existingLinkId  = 'plink_existing'
    const existingLinkUrl = 'https://buy.stripe.com/existing'
    vi.mocked(createServiceClient).mockReturnValue({
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-1', angler_name: 'Alice', angler_email: 'a@x.com', party_size: 2,
                    deposit_amount_cents: 20000, deposit_currency: 'EUR',
                    deposit_payment_link_id: existingLinkId,
                    deposit_payment_link_url: existingLinkUrl,
                  }, error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'inquiry_events') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { payload: { link_id: existingLinkId, amount_cents: 20000, currency: 'EUR' } },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }
        }
        return { select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }) }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-1', PRODUCT)

    expect(result).toEqual({ success: true, url: existingLinkUrl })
    expect(vi.mocked(stripe.products.create)).not.toHaveBeenCalled()
    expect(vi.mocked(stripe.paymentLinks.create)).not.toHaveBeenCalled()
    expect(vi.mocked(draftDepositLinkMessage)).not.toHaveBeenCalled()
  })

  it('FA-1.30: draft fails — link still created, draftError returned, no throw', async () => {
    mockAdmin()
    vi.mocked(stripe.products.create).mockResolvedValue({ id: 'prod_df' } as never)
    vi.mocked(stripe.prices.create).mockResolvedValue({ id: 'price_df' } as never)
    vi.mocked(stripe.paymentLinks.create).mockResolvedValue({ id: 'plink_df', url: 'https://buy.stripe.com/df' } as never)
    vi.mocked(draftDepositLinkMessage).mockRejectedValue(new Error('AI unavailable'))

    vi.mocked(createServiceClient).mockReturnValue({
      rpc: claimedRpc(),
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-df', angler_name: 'Lars', angler_email: 'l@no.no', party_size: 1,
                    deposit_amount_cents: 10000, deposit_currency: 'EUR',
                    deposit_payment_link_id: null, deposit_payment_link_url: null,
                  }, error: null,
                }),
              }),
            }),
            update: () => updated(),
          }
        }
        if (table === 'messages') {
          return {
            // Thread fetch: .select().eq().neq().order()
            select: () => ({
              eq: () => ({
                neq: () => ({
                  eq: () => ({ order: async () => ({ data: [], error: null }) }),
                }),
              }),
            }),
            insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-df' }, error: null }) }) }),
            update: () => updated(),
          }
        }
        return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-df' }, error: null }) }) }),
          update: () => updated(),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-df', PRODUCT)

    // Link is still created despite draft failure
    expect(result).toMatchObject({ success: true, url: 'https://buy.stripe.com/df' })
    expect((result as { draftError?: string }).draftError).toContain('AI unavailable')
  })

  it('FA-1.30: createPaymentLink always INSERTs a new draft — never overwrites existing drafts', async () => {
    mockAdmin()
    vi.mocked(stripe.products.create).mockResolvedValue({ id: 'prod_no' } as never)
    vi.mocked(stripe.prices.create).mockResolvedValue({ id: 'price_no' } as never)
    vi.mocked(stripe.paymentLinks.create).mockResolvedValue({ id: 'plink_no', url: 'https://buy.stripe.com/no' } as never)
    // Default mock returns string; we track inserts vs updates
    vi.mocked(draftDepositLinkMessage).mockResolvedValue('Here is your link.')

    const messagesUpdateSpy = vi.fn().mockReturnValue({ eq: () => ({ error: null }) })
    const messagesInsertSpy = vi.fn().mockReturnValue({
      select: () => ({ single: async () => ({ data: { id: 'draft-new' }, error: null }) }),
    })

    vi.mocked(createServiceClient).mockReturnValue({
      rpc: claimedRpc(),
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-no', angler_name: 'Gunnar', angler_email: 'g@is.is', party_size: 1,
                    deposit_amount_cents: 10000, deposit_currency: 'EUR',
                    deposit_payment_link_id: null, deposit_payment_link_url: null,
                  }, error: null,
                }),
              }),
            }),
            update: () => updated(),
          }
        }
        if (table === 'messages') {
          return {
            select: () => ({
              eq: () => ({
                neq: () => ({
                  eq: () => ({ order: async () => ({ data: [], error: null }) }),
                }),
              }),
            }),
            update: messagesUpdateSpy,
            insert: messagesInsertSpy,
          }
        }
        return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-x' }, error: null }) }) }),
          update: () => updated(),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-no', PRODUCT)

    expect(result).toMatchObject({ success: true })
    // messages table must never be updated — only inserted
    expect(messagesUpdateSpy).not.toHaveBeenCalled()
    expect(messagesInsertSpy).toHaveBeenCalledTimes(1)
    expect(messagesInsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'draft', drafted_by: 'agent', direction: 'outbound' }),
    )
  })

  it('deactivation fails: returns error, no prices.create or paymentLinks.create called', async () => {
    mockAdmin()
    const oldLinkId = 'plink_old'
    vi.mocked(stripe.products.create).mockResolvedValue({ id: 'prod_x' } as never)
    vi.mocked(stripe.paymentLinks.update).mockRejectedValue(new Error('Stripe network error'))

    vi.mocked(createServiceClient).mockReturnValue({
      from(table: string) {
        if (table === 'inquiries') {
          return {
            select: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: 'inq-1', angler_name: 'Bob', angler_email: 'b@x.com', party_size: 1,
                    deposit_amount_cents: 25000, deposit_currency: 'EUR',
                    deposit_payment_link_id: oldLinkId,
                    deposit_payment_link_url: 'https://buy.stripe.com/old',
                  }, error: null,
                }),
              }),
            }),
            update: () => updated(),
          }
        }
        if (table === 'inquiry_events') {
          // Old event has different amount → triggers deactivation path
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { payload: { link_id: oldLinkId, amount_cents: 20000, currency: 'EUR' } },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }
        }
        return {
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-x' }, error: null }) }) }),
          update: () => updated(),
        }
      },
    } as unknown as ReturnType<typeof createServiceClient>)

    const { createPaymentLink } = await import('@/actions/messages')
    const result = await createPaymentLink('inq-1', PRODUCT)

    expect(result).toEqual({ success: false, error: expect.stringContaining('deactivate') })
    expect(vi.mocked(stripe.prices.create)).not.toHaveBeenCalled()
    expect(vi.mocked(stripe.paymentLinks.create)).not.toHaveBeenCalled()
  })
})

