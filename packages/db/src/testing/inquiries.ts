/**
 * Throw-away inquiries with a conversation, for tests of the Inquiries list (FA-A.22), inside and
 * outside this package. Local stack only: the test setup aborts the run on any other database.
 */
import { randomUUID } from 'node:crypto'
import type { Database } from '../database.types'
import { createServiceClient } from '../server'

type Tables = Database['public']['Tables']

export interface TestMessage {
  /** Who wrote it and to whom. */
  who:      'client' | 'us' | 'us-to-guide' | 'guide'
  body:     string
  /** ISO time it was written. */
  at:       string
  /** ISO time it reached us; now when left out. */
  arrived?: string
  status?:  string
  channel?: 'email' | 'whatsapp' | 'instagram'
  /** An automatic mail ("Inquiry received"); false when left out. */
  automatic?: boolean
}

export interface TestInquiry {
  row?:       Partial<Tables['inquiries']['Insert']>
  messages?:  TestMessage[]
  ai?:        Partial<Tables['inquiry_ai_summaries']['Insert']>
  confirmedPartySize?: number
}

function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error != null) throw new Error(`test inquiries: ${error.message}`)
  return data
}

/** Inserts them all with few requests; `remove` deletes them with everything that hangs on them. */
export async function createTestInquiries(list: TestInquiry[]) {
  const db = createServiceClient()
  const ids: string[] = list.map(() => randomUUID())
  must(await db.from('inquiries').insert(list.map(({ row }, i) => ({
    angler_name: 'Test Client', angler_email: `client-${ids[i]}@inquiry.test`, ...row, id: ids[i],
  })), { defaultToNull: false }))
  const messages = list.flatMap(({ messages = [] }, i) => messages.map(m => ({
    inquiry_id:  ids[i],
    channel:     m.channel ?? 'email',
    direction:   m.who === 'client' || m.who === 'guide' ? 'inbound' : 'outbound',
    counterpart: m.who === 'client' || m.who === 'us' ? 'angler' : 'guide',
    status:      m.status ?? (m.who === 'client' || m.who === 'guide' ? 'received' : 'sent'),
    body:        m.body,
    occurred_at: m.at,
    automatic:   m.automatic ?? false,
    ...(m.arrived != null ? { created_at: m.arrived } : {}),
  })))
  if (messages.length > 0) must(await db.from('messages').insert(messages, { defaultToNull: false }))
  for (const [i, { ai, confirmedPartySize }] of list.entries()) {
    if (ai != null) {
      const written = ai.headline == null ? {} : { details: {}, written_at: new Date().toISOString(), read_at: new Date().toISOString() }
      must(await db.from('inquiry_ai_summaries').insert({ ...written, ...ai, inquiry_id: ids[i] }))
    }
    if (confirmedPartySize != null) must(await db.from('inquiry_trip_details').insert({ inquiry_id: ids[i], confirmed_party_size: confirmedPartySize }))
  }
  const remove = async () => {
    // In parts: the ids travel in the address.
    for (let i = 0; i < ids.length; i += 200) must(await db.from('inquiries').delete().in('id', ids.slice(i, i + 200)))
  }
  return { ids, remove }
}
