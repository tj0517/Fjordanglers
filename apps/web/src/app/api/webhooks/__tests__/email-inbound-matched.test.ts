/**
 * Email-inbound webhook — matched path. FA-1.25 / FA-1.27
 *
 * FA-1.25: classifyInquiry (old agent rounds) must NOT be called on inbound emails.
 * FA-A.20: the client's message moves new → qualifying whatever the agent did and whether or
 * not it is switched on. FA-1.27: flag-off means no agent call.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

// ─── Hoisted mutable env so tests can flip AI_AUTO_REPLY_ENABLED ──────────────
const mockEnv = vi.hoisted(() => ({
  RESEND_INBOUND_SECRET:  undefined as string | undefined,
  RESEND_API_KEY:         'test-resend' as string,
  AI_AUTO_REPLY_ENABLED:  true,
}))

// ─── Module mocks ─────────────────────────────────────────────────────────────

const anthropicCreateMock = vi.fn()
vi.mock('@fa/db/server', () => ({ createServiceClient: vi.fn() }))

vi.mock('@/lib/env', () => ({ env: mockEnv }))

vi.mock('@/lib/inquiry-matcher', () => ({
  matchInquiryByEmail: vi.fn().mockResolvedValue('inq-matched'),
}))

vi.mock('@fa/core/ai/inquiry-agent', () => ({ classifyInquiry: vi.fn() }))

vi.mock('@fa/core/events/emit', () => ({
  emitEvent:  vi.fn().mockResolvedValue('evt-1'),
  EventError: class EventError extends Error {},
}))

vi.mock('@fa/core/ai/auto-send', () => ({
  autoSendReply:     vi.fn().mockResolvedValue(null),
}))

vi.mock('@fa/core/inquiries/state', async importOriginal => ({
  ...(await importOriginal<typeof import('@fa/core/inquiries/state')>()),
  transition:     vi.fn().mockResolvedValue({ from: 'new', to: 'qualifying' }),
  TransitionError: class TransitionError extends Error {},
}))

import { createServiceClient } from '@fa/db/server'
import { classifyInquiry } from '@fa/core/ai/inquiry-agent'
import { transition } from '@fa/core/inquiries/state'
import { autoSendReply } from '@fa/core/ai/auto-send'

// ─── Shared helpers ───────────────────────────────────────────────────────────

function buildPayload() {
  return {
    type: 'email.received',
    data: {
      email_id: 'email-inbound-1',
      from:     'angler@example.com',
      to:       ['leads@fjordanglers.com'],
      subject:  'Re: trip booking',
      text:     'I would like to confirm my trip dates.',
    },
  }
}

function makeRequest(payload = buildPayload()) {
  return new NextRequest('http://localhost/api/webhooks/email-inbound', {
    method:  'POST',
    headers: { 'content-type': 'application/json' },
    body:    JSON.stringify(payload),
  })
}

const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => ({ data: 'msg-1', error: null }))

function setupDb(status = 'new') {
  vi.mocked(createServiceClient).mockReturnValue({
    rpc,
    from: (table: string) => {
      if (table === 'messages') {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: 'msg-1' }, error: null }),
            }),
          }),
          update: () => ({ eq: () => ({ error: null }) }),
        }
      }
      if (table === 'inquiries') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'inq-matched', status }, error: null }),
            }),
          }),
          update: () => ({ eq: () => ({ error: null }) }),
        }
      }
      return {
        insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'row-1' }, error: null }) }) }),
        update: () => ({ eq: () => ({ error: null }) }),
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      }
    },
  } as unknown as ReturnType<typeof createServiceClient>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockEnv.AI_AUTO_REPLY_ENABLED = true
  process.env.RESEND_DEV_FAKE = '1'
})

afterEach(() => {
  delete process.env.RESEND_DEV_FAKE
})

// ─── FA-1.25: classifyInquiry not called on inbound ──────────────────────────

describe('email-inbound webhook — matched path, FA-1.25', () => {
  it('does not call classifyInquiry when an email matches an existing inquiry', async () => {
    setupDb()
    const { POST } = await import('@/app/api/webhooks/email-inbound/route')
    const response  = await POST(makeRequest())

    expect(response.status).toBe(200)
    expect(vi.mocked(classifyInquiry)).toHaveBeenCalledTimes(0)
    expect(anthropicCreateMock).toHaveBeenCalledTimes(0)
  })
})

// ─── FA-A.20: the phase follows the client's message ─────────────────────────

describe('email-inbound webhook — client message and the phase, FA-A.20', () => {
  it('moves new → qualifying as the system, before the agent runs', async () => {
    setupDb('new')

    const { POST } = await import('@/app/api/webhooks/email-inbound/route')
    await POST(makeRequest())

    expect(vi.mocked(transition)).toHaveBeenCalledTimes(1)
    const [, , toStatus, opts] = vi.mocked(transition).mock.calls[0] as unknown as [unknown, unknown, string, Record<string, unknown>]
    expect(toStatus).toBe('qualifying')
    expect(opts).toMatchObject({ actor: { kind: 'system' }, source: 'webhook', channel: 'email' })
    // The message and its message.received event are one call of the database (FA-A.38).
    expect(rpc).toHaveBeenCalledExactlyOnceWith('record_email', expect.objectContaining({ p_inquiry_id: 'inq-matched', p_direction: 'inbound', p_counterpart: 'angler' }))
    expect(vi.mocked(transition).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(autoSendReply).mock.invocationCallOrder[0])
  })

  it('leaves an inquiry that is past new where it is', async () => {
    setupDb('waiting_guide')

    const { POST } = await import('@/app/api/webhooks/email-inbound/route')
    await POST(makeRequest())

    expect(vi.mocked(transition)).not.toHaveBeenCalled()
  })

  it('moves the phase and does NOT call autoSendReply when AI_AUTO_REPLY_ENABLED is false', async () => {
    mockEnv.AI_AUTO_REPLY_ENABLED = false
    setupDb('new')

    const { POST } = await import('@/app/api/webhooks/email-inbound/route')
    await POST(makeRequest())

    expect(vi.mocked(transition)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(autoSendReply)).not.toHaveBeenCalled()
    expect(anthropicCreateMock).toHaveBeenCalledTimes(0)
  })
})
