/**
 * FA-1.13 — WhatsApp webhook tests.
 *
 * Part A — HMAC Option B:
 *   RED: no WHATSAPP_APP_SECRET → 401
 *   RED: secret present + bad signature → 401
 *   GREEN: secret present + correct signature → 200
 *
 * Part B — Inbound routing:
 *   - Guide phone match → messages row (counterpart='guide') + emitEvent
 *   - Angler phone match → messages row (counterpart='angler') + emitEvent
 *   - Unknown number → unmatched_messages, NO messages row
 *   - Multi-match (2 candidates) → unmatched_messages, NO messages row
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import crypto from 'crypto'
import { emitEvent } from '@fa/core/events/emit'
import { applyAnglerMessage } from '@fa/core/inquiries/incoming-message'
import { matchInboundPhone } from '@/lib/inquiry-matcher'
import { whatsappAdapter } from '@fa/core/channels/whatsapp'
import type { InboundMessage } from '@fa/core/channels/types'
import { SITE_URL } from '@fa/db/shared/site'

// ─── Mutable env stub ─────────────────────────────────────────────────────────

const mockEnv: Record<string, string | undefined> = {
  WHATSAPP_VERIFY_TOKEN:    'verify-token',
  WHATSAPP_APP_SECRET:      undefined,
  WHATSAPP_TEMPLATE_GUIDE:  'fa_guide_new_inquiry',
  WHATSAPP_TEMPLATE_ANGLER: 'fa_angler_update',
}
vi.mock('@/lib/env', () => ({ env: mockEnv }))

// ─── DB insert / update trackers ─────────────────────────────────────────────

const dbInserts: { table: string; row: Record<string, unknown> }[] = []
const dbUpdates: { table: string; data: Record<string, unknown>; field: string; val: unknown }[] = []

vi.mock('@fa/db/server', () => ({
  createServiceClient: vi.fn(() => ({
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        dbInserts.push({ table, row })
        return { select: () => ({ single: async () => ({ data: { id: 'msg-inserted' }, error: null }) }) }
      },
      update: (data: Record<string, unknown>) => ({
        eq: (field: string, val: unknown) => {
          dbUpdates.push({ table, data, field, val })
          return { error: null }
        },
      }),
    }),
  })),
}))

vi.mock('@/lib/inquiry-matcher', () => ({
  matchInboundPhone: vi.fn().mockResolvedValue([]),
}))

vi.mock('@fa/core/channels/whatsapp', () => ({
  whatsappAdapter: {
    parseInbound: vi.fn().mockReturnValue(null),
    canSendFreeform: vi.fn().mockReturnValue(false),
    send: vi.fn(),
  },
}))

vi.mock('@fa/core/events/emit', () => ({
  emitEvent: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@fa/core/inquiries/incoming-message', () => ({ applyAnglerMessage: vi.fn() }))

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SECRET = 'correct-secret'

function hmac(secret: string, body: string): string {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex')
}

const EMPTY_PAYLOAD = JSON.stringify({ object: 'whatsapp_business_account', entry: [] })

const PAYLOAD_WITH_MESSAGE = JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [{
    id: 'entry-1',
    changes: [{
      value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '48987654321', phone_number_id: 'ph-1' },
        contacts: [{ wa_id: '48123456789', profile: { name: 'Test User' } }],
        messages: [{
          from:      '48123456789',
          id:        'wamid-test-1',
          timestamp: '1726660000',
          type:      'text',
          text:      { body: 'Hello FA' },
        }],
      },
      field: 'messages',
    }],
  }],
})

const MOCK_INBOUND: InboundMessage = {
  from:        '+48123456789',
  body:        'Hello FA',
  externalId:  'wamid-test-1',
  occurredAt:  new Date('2024-09-18T10:00:00Z'),
  media:       null,
  threadKey:   '+48123456789',
}

function makeRequest(body: string, opts: { signature?: string; omitSig?: boolean } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (!opts.omitSig && opts.signature != null) {
    headers['x-hub-signature-256'] = opts.signature
  }
  return new Request(`${SITE_URL}/api/webhooks/whatsapp`, {
    method: 'POST', headers, body,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  dbInserts.length = 0
  dbUpdates.length = 0
  mockEnv.WHATSAPP_APP_SECRET = undefined
})

// ═══════════════════════════════════════════════════════════════════════════════
// Part A — HMAC Option B
// ═══════════════════════════════════════════════════════════════════════════════

describe('HMAC Option B — no secret configured', () => {
  it('returns 401 when WHATSAPP_APP_SECRET is absent', async () => {
    mockEnv.WHATSAPP_APP_SECRET = undefined
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(makeRequest(EMPTY_PAYLOAD, { omitSig: true }))
    expect(res.status).toBe(401)
    expect(await res.text()).toContain('not configured')
  })
})

describe('HMAC Option B — bad signature', () => {
  it('returns 401 when signature is wrong', async () => {
    mockEnv.WHATSAPP_APP_SECRET = SECRET
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(makeRequest(EMPTY_PAYLOAD, { signature: 'sha256=bad-sig' }))
    expect(res.status).toBe(401)
    expect(await res.text()).toContain('Invalid signature')
  })
})

describe('HMAC Option B — correct signature', () => {
  it('returns 200 when secret present and signature matches', async () => {
    mockEnv.WHATSAPP_APP_SECRET = SECRET
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(makeRequest(EMPTY_PAYLOAD, { signature: hmac(SECRET, EMPTY_PAYLOAD) }))
    expect(res.status).toBe(200)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// Part B — Inbound routing
// ═══════════════════════════════════════════════════════════════════════════════

function setupSignedRequest() {
  mockEnv.WHATSAPP_APP_SECRET = SECRET
  vi.mocked(whatsappAdapter.parseInbound).mockReturnValueOnce(MOCK_INBOUND)
  return makeRequest(PAYLOAD_WITH_MESSAGE, { signature: hmac(SECRET, PAYLOAD_WITH_MESSAGE) })
}

describe('Inbound routing — guide phone match', () => {
  it('inserts messages row with counterpart=guide and emits message.received', async () => {
    vi.mocked(matchInboundPhone).mockResolvedValueOnce([
      { inquiryId: 'inq-1', counterpart: 'guide', counterpartId: 'guide-1' },
    ])
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(setupSignedRequest())
    expect(res.status).toBe(200)

    const msgInsert = dbInserts.find(i => i.table === 'messages')
    expect(msgInsert).toBeDefined()
    expect(msgInsert?.row).toMatchObject({
      channel:        'whatsapp',
      direction:      'inbound',
      counterpart:    'guide',
      counterpart_id: 'guide-1',
    })

    expect(vi.mocked(emitEvent)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type:      'message.received',
        source:    'webhook',
        channel:   'whatsapp',
        inquiryId: 'inq-1',
      }),
    )
    expect(vi.mocked(applyAnglerMessage)).not.toHaveBeenCalled()
  })
})

describe('Inbound routing — angler phone match', () => {
  it('inserts messages row with counterpart=angler and emits message.received', async () => {
    vi.mocked(matchInboundPhone).mockResolvedValueOnce([
      { inquiryId: 'inq-2', counterpart: 'angler', counterpartId: null },
    ])
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(setupSignedRequest())
    expect(res.status).toBe(200)

    const msgInsert = dbInserts.find(i => i.table === 'messages')
    expect(msgInsert).toBeDefined()
    expect(msgInsert?.row).toMatchObject({
      channel:        'whatsapp',
      direction:      'inbound',
      counterpart:    'angler',
      counterpart_id: null,
    })

    expect(vi.mocked(emitEvent)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: 'message.received', inquiryId: 'inq-2' }),
    )
    expect(msgInsert?.row.media).toEqual([])  // NOT NULL in the database (FA-A.20)
    expect(vi.mocked(applyAnglerMessage)).toHaveBeenCalledWith(
      expect.anything(),
      { inquiryId: 'inq-2', channel: 'whatsapp', source: 'webhook', receivedAt: MOCK_INBOUND.occurredAt.toISOString(), funnel: expect.anything() },
    )
  })
})

describe('Inbound routing — unknown number', () => {
  it('inserts into unmatched_messages and does NOT insert into messages', async () => {
    vi.mocked(matchInboundPhone).mockResolvedValueOnce([])
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(setupSignedRequest())
    expect(res.status).toBe(200)

    expect(dbInserts.find(i => i.table === 'unmatched_messages')).toBeDefined()
    expect(dbInserts.find(i => i.table === 'messages')).toBeUndefined()
    expect(vi.mocked(emitEvent)).not.toHaveBeenCalled()
  })
})

describe('Inbound routing — multi-match (2 open inquiries)', () => {
  it('inserts into unmatched_messages with candidates list, NO messages insert', async () => {
    vi.mocked(matchInboundPhone).mockResolvedValueOnce([
      { inquiryId: 'inq-A', counterpart: 'angler', counterpartId: null },
      { inquiryId: 'inq-B', counterpart: 'angler', counterpartId: null },
    ])
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(setupSignedRequest())
    expect(res.status).toBe(200)

    const unmatchedInsert = dbInserts.find(i => i.table === 'unmatched_messages')
    expect(unmatchedInsert).toBeDefined()
    const payload = unmatchedInsert?.row?.raw_payload as { candidates?: string[] } | undefined
    expect(payload?.candidates).toEqual(expect.arrayContaining(['inq-A', 'inq-B']))
    expect(dbInserts.find(i => i.table === 'messages')).toBeUndefined()
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// Part C — Delivery status updates
// ═══════════════════════════════════════════════════════════════════════════════

const STATUS_PAYLOAD = JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [{
    id: 'e1',
    changes: [{
      value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '+48987654321', phone_number_id: 'ph-1' },
        statuses: [
          { id: 'wamid.sent-1',      status: 'sent',      timestamp: '1700000001', recipient_id: 'r1' },
          { id: 'wamid.delivered-1', status: 'delivered', timestamp: '1700000002', recipient_id: 'r1' },
          { id: 'wamid.read-1',      status: 'read',      timestamp: '1700000003', recipient_id: 'r1' },
        ],
      },
      field: 'messages',
    }],
  }],
})

const UNKNOWN_STATUS_PAYLOAD = JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [{
    id: 'e1',
    changes: [{
      value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '+48987654321', phone_number_id: 'ph-1' },
        statuses: [
          { id: 'wamid.x', status: 'unknown_status', timestamp: '1700000001', recipient_id: 'r1' },
        ],
      },
      field: 'messages',
    }],
  }],
})

describe('Delivery status updates — sent/delivered/read', () => {
  it('updates messages.status for each known status', async () => {
    mockEnv.WHATSAPP_APP_SECRET = SECRET
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(makeRequest(STATUS_PAYLOAD, { signature: hmac(SECRET, STATUS_PAYLOAD) }))
    expect(res.status).toBe(200)

    const updates = dbUpdates.filter(u => u.table === 'messages')
    expect(updates).toHaveLength(3)
    expect(updates.map(u => u.data.status)).toEqual(
      expect.arrayContaining(['sent', 'delivered', 'read']),
    )
    expect(updates.map(u => u.val)).toEqual(
      expect.arrayContaining(['wamid.sent-1', 'wamid.delivered-1', 'wamid.read-1']),
    )
  })
})

describe('Delivery status updates — unknown status', () => {
  it('does not update messages for an unknown status value', async () => {
    mockEnv.WHATSAPP_APP_SECRET = SECRET
    const { POST } = await import('@/app/api/webhooks/whatsapp/route')
    const res = await POST(makeRequest(UNKNOWN_STATUS_PAYLOAD, { signature: hmac(SECRET, UNKNOWN_STATUS_PAYLOAD) }))
    expect(res.status).toBe(200)
    expect(dbUpdates.filter(u => u.table === 'messages')).toHaveLength(0)
  })
})
