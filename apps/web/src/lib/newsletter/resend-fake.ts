/**
 * Resend with RESEND_DEV_FAKE=1 (FA-7.22): the same calls, answered from memory, so the whole path can
 * be walked on a developer's machine and no mail, contact or campaign ever leaves it. Also what the
 * tests put behind `fetch`. Shapes as in the Resend API reference, read 2026-12-23.
 */
export interface FakeContact { id: string; unsubscribed: boolean; segments: Set<string> }
export interface FakeResend {
  contacts:   Map<string, FakeContact>
  /** Every campaign that was created and sent, with the addresses it went to. */
  campaigns:  { id: string; body: Record<string, unknown>; to: string[] }[]
  emails:     Record<string, unknown>[]
  answer:     (method: string, path: string, body: unknown) => { status: number; json: unknown }
}

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value != null ? { ...value } : {})
const PAGE_MAX = 100

export function createFakeResend(): FakeResend {
  const contacts: FakeResend['contacts'] = new Map()
  const campaigns: FakeResend['campaigns'] = []
  const emails: FakeResend['emails'] = []
  const notFound = { status: 404, json: { name: 'not_found', statusCode: 404, message: 'Contact not found' } }
  const one = (key: string) => [...contacts].find(([email, contact]) => email === key || contact.id === key)
  const shown = ([email, contact]: [string, FakeContact]) => ({ id: contact.id, email, unsubscribed: contact.unsubscribed, created_at: '2026-12-23T10:00:00.000Z' })

  const answer: FakeResend['answer'] = (method, path, body) => {
    const url = new URL(path, 'https://fake.invalid')
    const [root, key = '', sub, segment = ''] = url.pathname.split('/').slice(1).map(decodeURIComponent)
    const sent = record(body)
    if (method === 'POST' && root === 'emails') { emails.push(sent); return { status: 200, json: { id: crypto.randomUUID() } } }
    if (method === 'POST' && root === 'broadcasts') {
      const id = crypto.randomUUID()
      const to = [...contacts].filter(([, contact]) => !contact.unsubscribed && contact.segments.has(String(sent.segment_id))).map(([email]) => email)
      campaigns.push({ id, body: sent, to })
      return { status: 200, json: { object: 'broadcast', id } }
    }
    if (root === 'segments' && method === 'GET' && sub === 'contacts') {
      const all = [...contacts].filter(([, contact]) => contact.segments.has(key)).map(shown)
      const from = all.findIndex(contact => contact.id === url.searchParams.get('after')) + 1
      const page = all.slice(from, from + Math.min(PAGE_MAX, Number(url.searchParams.get('limit') ?? 20)))
      return { status: 200, json: { object: 'list', has_more: from + page.length < all.length, data: page } }
    }
    if (root === 'contacts' && method === 'POST' && key === '') {
      const segments = Array.isArray(sent.segments) ? sent.segments.map(s => String(record(s).id)) : []
      const contact = { id: crypto.randomUUID(), unsubscribed: sent.unsubscribed === true, segments: new Set(segments) }
      contacts.set(String(sent.email), contact)
      return { status: 201, json: { object: 'contact', id: contact.id } }
    }
    if (root === 'contacts') {
      const found = one(key)
      if (found == null) return notFound
      const [, contact] = found
      if (sub === 'segments') {
        if (method === 'GET') return { status: 200, json: { object: 'list', has_more: false, data: [...contact.segments].map(id => ({ id, name: 'segment' })) } }
        if (method === 'POST') contact.segments.add(segment)
        if (method === 'DELETE') contact.segments.delete(segment)
        return { status: 200, json: { id: segment } }
      }
      if (method === 'PATCH' && typeof sent.unsubscribed === 'boolean') contact.unsubscribed = sent.unsubscribed
      return { status: 200, json: method === 'GET' ? { object: 'contact', ...shown(found) } : { object: 'contact', id: contact.id } }
    }
    return { status: 404, json: { name: 'not_found', statusCode: 404, message: 'The requested endpoint does not exist.' } }
  }
  return { contacts, campaigns, emails, answer }
}
