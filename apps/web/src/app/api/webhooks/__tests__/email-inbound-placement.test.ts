/**
 * FA-A.38 — where a copy of a mail sent from our mailbox lands, on the local database and through the real
 * route: the thread it answers, then the client it was written to, then the guide's one open client. What
 * is not certain is on no card. And who may call the route at all.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const SECRET = `whsec_${Buffer.from('a-secret-for-this-test-only').toString('base64')}`
const env = vi.hoisted(() => ({
  RESEND_INBOUND_SECRET: undefined as string | undefined, FA_OUTBOUND_ADDRESSES: undefined as string | undefined, RESEND_API_KEY: 'test', AI_AUTO_REPLY_ENABLED: true, FA_EMAIL: 'contact@fjordanglers.com',
}))
vi.mock('@/lib/env', async original => {
  const real = await original<{ env: Record<string, unknown> }>()
  return { ...real, env: new Proxy(real.env, { get: (target, key: string) => (key in env ? env[key as keyof typeof env] : target[key]) }) }
})
vi.mock('@/lib/inquiry-ai', () => ({ scheduleInquiryAi: vi.fn() }))
vi.mock('@fa/core/ai/auto-send', () => ({ autoSendReply: vi.fn() }))

import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { autoSendReply } from '@fa/core/ai/auto-send'
import { readInquiryCard } from '@fa/core/inquiries/card'
import { scheduleInquiryAi } from '@/lib/inquiry-ai'
import { POST } from '@/app/api/webhooks/email-inbound/route'

const db = createServiceClient()
const run = randomUUID().slice(0, 8)
const FA = 'FjordAnglers <hello@fjordanglers.com>'
const guides: string[] = []
const cleanUp: (() => Promise<void>)[] = []

const inquiry = async (row: Record<string, unknown> = {}) => {
  const { ids, remove } = await createTestInquiries([{ row }])
  cleanUp.push(remove)
  return ids[0]
}
async function guide(name: string, email: string) {
  const { data, error } = await db.from('guides').insert({ full_name: name, country: 'Norway', languages: [], fish_expertise: [], invite_email: email }).select('id').single()
  if (error != null) throw new Error(error.message)
  guides.push(data.id)
  return data.id
}
const messagesOf = async (id: string) => (await db.from('messages')
  .select('direction, counterpart, counterpart_id, status, drafted_by, occurred_at').eq('inquiry_id', id).order('occurred_at')).data ?? []

interface Mail { to: string; cc?: string; from?: string; headers?: Record<string, string>; text?: string; html?: string; messageId?: string }
/** The mail as Resend holds it: the webhook names it, the route reads it. */
async function arrive(mail: Mail, { headers = {}, emailId = `mail-${randomUUID()}`, resend, database }: {
  headers?: Record<string, string>; emailId?: string
  /** Instead of the mail: Resend's answer. */
  resend?: () => Response
  /** The database read that fails: a part of its address. */
  database?: string
} = {}) {
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const address = url instanceof Request ? url.url : String(url)
    if (database != null && decodeURIComponent(address).includes(database)) return Response.json({ code: '57014', message: `timeout for ${mail.to}` }, { status: 500 })
    if (!address.startsWith('https://api.resend.com/')) return realFetch(url, init)
    if (resend != null) return resend()
    return Response.json({ message_id: mail.messageId ?? `<${emailId}@zoho.test>`, text: mail.text ?? 'Written in the mailbox', html: mail.html, to: ['copies@fjordanglers.com'], headers: { To: mail.to, ...(mail.cc != null ? { Cc: mail.cc } : {}), Date: 'Mon, 21 Dec 2026 09:30:00 +0100', ...mail.headers } })
  })
  const body = JSON.stringify({ type: 'email.received', data: { email_id: emailId, from: mail.from ?? FA, to: ['copies@fjordanglers.com'], subject: 'About the trip' } })
  const res = await POST(new Request('http://localhost/api/webhooks/email-inbound', { method: 'POST', body, headers }))
  vi.unstubAllGlobals()
  return { status: res.status, emailId }
}
const realFetch = globalThis.fetch
const storedAs = async (emailId: string) => (await db.from('messages').select('inquiry_id').eq('external_id', emailId)).data ?? []
const SENT = { direction: 'outbound', status: 'sent', drafted_by: 'admin', occurred_at: '2026-12-21T08:30:00+00:00' }

let logged: string[]
beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.RESEND_DEV_FAKE
  env.RESEND_INBOUND_SECRET = env.FA_OUTBOUND_ADDRESSES = undefined
  logged = []
  for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...args) => { logged.push(args.map(String).join(' ')) })
})
afterAll(async () => {
  for (const remove of cleanUp) await remove()
  await db.from('guides').delete().in('id', guides)
})

describe('a copy of our own mail finds its card', () => {
  it('to a client: sent by us, with the date it was sent, once, and the client’s side is read again', async () => {
    const id = await inquiry()
    const mail = { to: `Client <client-${id}@inquiry.test>` }
    const { status, emailId } = await arrive(mail)
    expect(status).toBe(200)
    await arrive(mail, { emailId })                                              // delivered twice
    await arrive({ ...mail, messageId: `<${emailId}@zoho.test>` })               // a second copy of the same mail
    expect(await messagesOf(id)).toEqual([{ ...SENT, counterpart: 'angler', counterpart_id: null }])
    expect(scheduleInquiryAi).toHaveBeenCalledTimes(1)
  })

  it('is known by its sender: our two addresses, or the ones the settings name', async () => {
    const id = await inquiry()
    const to = `client-${id}@inquiry.test`
    await arrive({ to, from: 'contact@fjordanglers.com' })
    env.FA_OUTBOUND_ADDRESSES = 'tj@custom.test, Other <other@custom.test>'
    await arrive({ to, from: 'Other <OTHER@custom.test>' })
    expect((await messagesOf(id)).map(m => m.direction)).toEqual(['outbound', 'outbound'])
  })

  it('to a guide with one open client: on that client’s card, named "to the guide"; closed clients do not count', async () => {
    const jon = await guide('Jon Testson', `jon-${run}@guide.test`)
    const id = await inquiry({ assigned_guide_id: jon, status: 'waiting_guide' })
    await inquiry({ assigned_guide_id: jon, status: 'lost' })
    await arrive({ to: `"Testson, Jon" <JON-${run}@guide.test>` })
    expect(await messagesOf(id)).toEqual([{ ...SENT, counterpart: 'guide', counterpart_id: jon }])
    const card = await readInquiryCard(id)
    expect(card?.thread.filter(m => m.from === 'us-to-guide')).toMatchObject([{ guideName: 'Jon Testson' }])
  })

  it('an answer in a known thread, the client’s or a guide’s, wins over the address', async () => {
    const ann = await guide('Ann Testson', `ann-${run}@guide.test`)
    const [one, two] = [await inquiry({ assigned_guide_id: ann }), await inquiry({ assigned_guide_id: ann })]
    const thread = (n: string) => `<thread-${n}-${run}@mail.test>`
    await db.from('messages').insert([
      { inquiry_id: one, channel: 'email', direction: 'inbound', counterpart: 'angler', body: 'x', status: 'received', email_message_id: thread('client') },
      { inquiry_id: two, channel: 'email', direction: 'inbound', counterpart: 'guide', counterpart_id: ann, body: 'x', status: 'received', email_message_id: thread('guide') },
    ])
    await arrive({ to: 'another-address@client.test', headers: { 'In-Reply-To': thread('client') } })
    await arrive({ to: `ann-${run}@guide.test`, headers: { References: `<unknown@mail.test> ${thread('guide')}` } })
    expect((await messagesOf(one)).filter(m => m.direction === 'outbound')).toEqual([{ ...SENT, counterpart: 'angler', counterpart_id: null }])
    expect((await messagesOf(two)).filter(m => m.direction === 'outbound')).toEqual([{ ...SENT, counterpart: 'guide', counterpart_id: ann }])
  })

  it('RED: to nobody we know, or to a guide with two open clients (one assigned, one asked): on no card, and the log names nobody', async () => {
    const two = await guide('Two Clients', `two-${run}@guide.test`)
    const assigned = await inquiry({ assigned_guide_id: two })
    const asked = await inquiry()
    const { error } = await db.from('guide_requests').insert({
      inquiry_id: asked, guide_id: two, token_hash: createHash('sha256').update(run).digest('hex'), token_expires_at: '2099-01-01T00:00:00Z', channel: 'app', created_by: randomUUID(),
    })
    expect(error).toBeNull()
    const { count: before } = await db.from('unmatched_messages').select('id', { count: 'exact', head: true })
    for (const [to, reason] of [[`accountant-${run}@office.test`, 'no guide'], [`two-${run}@guide.test`, 'several open clients']]) {
      const { status, emailId } = await arrive({ to })
      expect(status).toBe(200)
      expect(await storedAs(emailId)).toEqual([])
      expect(logged.at(-1)).toBe(`[email-inbound] outbound ${emailId} not placed: ${reason}`)
    }
    expect([...await messagesOf(assigned), ...await messagesOf(asked)]).toEqual([])
    expect((await db.from('unmatched_messages').select('id', { count: 'exact', head: true })).count).toBe(before)
    expect(logged.join('\n')).not.toMatch(/@guide\.test|@office\.test|Written in/)
  })

  it('a mail to a guide changes nothing on the client’s side: phase, silence, last contact, agent, AI pass', async () => {
    const eva = await guide('Eva Testson', `eva-${run}@guide.test`)
    const id = await inquiry({ assigned_guide_id: eva, status: 'qualifying', last_contact_at: '2026-12-10T10:00:00Z' })
    await db.from('messages').insert({ inquiry_id: id, channel: 'email', direction: 'outbound', counterpart: 'angler', body: 'x', status: 'sent', occurred_at: '2026-12-10T10:00:00Z' })
    const state = async () => ({
      card: await readInquiryCard(id).then(card => ({ phase: card?.phase, silence: card?.standing.silence.client, ours: card?.standing.silence.ours })),
      row: (await db.from('inquiries').select('status, last_contact_at, stage_reached').eq('id', id).single()).data,
    })
    const before = await state()
    expect(before.card.ours).toBeGreaterThan(0)
    await arrive({ to: `eva-${run}@guide.test` })
    expect(await messagesOf(id)).toHaveLength(2)
    expect(await state()).toEqual(before)
    expect(scheduleInquiryAi).not.toHaveBeenCalled()
    expect(autoSendReply).not.toHaveBeenCalled()
  })
})

describe('a mail in a known thread: the thread names the client, the recipients whom it was written to', () => {
  const at = (name: string) => `${name}-${run}@guide.test`
  let gil: string
  let una: string
  let id: string
  let client: string
  /** Message-IDs of the client's and of Gil's last mail about this inquiry. */
  let fromClient: string
  let fromGil: string
  beforeAll(async () => { [gil, una] = [await guide('Gil Testson', at('gil')), await guide('Una Testson', at('una'))] })
  beforeEach(async () => {
    // Gil has another open client: only the thread says which one the mail is about.
    await inquiry({ assigned_guide_id: gil })
    id = await inquiry({ assigned_guide_id: gil, status: 'qualifying', last_contact_at: '2026-12-10T10:00:00Z' })
    client = `client-${id}@inquiry.test`
    ;[fromClient, fromGil] = ['c', 'g'].map(who => `<${who}-${id}@mail.test>`)
    const { error } = await db.from('messages').insert([
      { inquiry_id: id, channel: 'email', direction: 'inbound', counterpart: 'angler', body: 'x', status: 'received', occurred_at: '2026-12-10T10:00:00Z', email_message_id: fromClient },
      { inquiry_id: id, channel: 'email', direction: 'inbound', counterpart: 'guide', counterpart_id: gil, body: 'x', status: 'received', occurred_at: '2026-12-11T10:00:00Z', email_message_id: fromGil },
    ])
    if (error != null) throw new Error(error.message)
  })
  const sent = async () => (await messagesOf(id)).filter(m => m.direction === 'outbound').map(m => [m.counterpart, m.counterpart_id])

  it('a client’s mail forwarded to a guide: to the guide, and nothing changes on the client’s side', async () => {
    const state = async () => ({
      card: await readInquiryCard(id).then(card => ({ phase: card?.phase, silence: card?.standing.silence.client })),
      row: (await db.from('inquiries').select('status, last_contact_at, stage_reached').eq('id', id).single()).data,
    })
    const before = await state()
    expect((await arrive({ to: at('gil'), headers: { References: fromClient } })).status).toBe(200)
    expect(await sent()).toEqual([['guide', gil]])
    expect(await state()).toEqual(before)
    expect(scheduleInquiryAi).not.toHaveBeenCalled()
    expect(autoSendReply).not.toHaveBeenCalled()
  })

  it.each<[string, () => Mail & { cites: string }, () => [string, string | null][]]>([
    ['the client’s thread, to the client and a guide: to the client', () => ({ to: `${at('gil')}, ${client.toUpperCase()}`, cites: fromClient }), () => [['angler', null]]],
    ['the client’s thread, to a guide with the client in copy: to the client', () => ({ to: at('gil'), cc: client, cites: fromClient }), () => [['angler', null]]],
    ['the client’s thread, to an address nobody knows: to the client', () => ({ to: `work-${run}@client.test`, cites: fromClient }), () => [['angler', null]]],
    ['the client’s thread, to a guide who never had this client: to that guide', () => ({ to: at('una'), cites: fromClient }), () => [['guide', una]]],
    ['a guide’s thread, only to the client: to the client', () => ({ to: client, cites: fromGil }), () => [['angler', null]]],
    ['a guide’s thread, to another guide: to that one', () => ({ to: at('una'), cites: fromGil }), () => [['guide', una]]],
    ['a guide’s thread, to an address nobody knows: to the guide of the thread', () => ({ to: `boat-${run}@office.test`, cites: fromGil }), () => [['guide', gil]]],
    ['a guide’s thread, to that guide and another: to the guide of the thread', () => ({ to: at('gil'), cc: at('una'), cites: fromGil }), () => [['guide', gil]]],
  ])('%s', async (_what, mail, expected) => {
    const { cites, ...rest } = mail()
    await arrive({ ...rest, headers: { 'In-Reply-To': cites } })
    expect(await sent()).toEqual(expected())
    expect(scheduleInquiryAi).toHaveBeenCalledTimes(expected()[0][0] === 'angler' ? 1 : 0)
  })

  it('RED: the client’s thread, to two guides: whose it is is not certain, so on no card', async () => {
    const { status, emailId } = await arrive({ to: `${at('gil')}, ${at('una')}`, headers: { 'In-Reply-To': fromClient } })
    expect(status).toBe(200)
    expect(await sent()).toEqual([])
    expect(logged.at(-1)).toBe(`[email-inbound] outbound ${emailId} not placed: several guides`)
  })
})

describe('what could not be read is not lost: 500, no new row, and the next delivery stores it once', () => {
  const unmatched = async (from: string) => (await db.from('unmatched_messages').select('id').eq('from_identifier', from)).data?.length
  const down = { resend: () => new Response('down', { status: 503 }) }
  const strange = { resend: () => Response.json({ text: 42 }) }
  const offline = { resend: () => { throw new TypeError('fetch failed') } }
  // The two lookups of the route: by the ids a mail cites, and by an address.
  const byIds = { database: 'email_message_id=in.' }
  const byAddress = { database: 'angler_email=ilike.' }
  const byGuide = { database: 'rpc/guide_mail_candidates' }

  it.each<[string, 'in' | 'out', Parameters<typeof arrive>[1]]>([
    ['a client’s mail, Resend answers 503', 'in', down],
    ['a client’s mail, Resend cannot be reached', 'in', offline],
    ['a client’s mail, Resend answers something else', 'in', strange],
    ['a client’s mail, the lookup by ids fails', 'in', byIds],
    ['a client’s mail, the lookup by address fails', 'in', byAddress],
    ['our mail, Resend answers 503', 'out', down],
    ['our mail, Resend cannot be reached', 'out', offline],
    ['our mail, the lookup by ids fails', 'out', byIds],
    ['our mail, the lookup by address fails', 'out', byAddress],
  ])('RED: %s', async (_what, direction, failure) => {
    const id = await inquiry()
    const client = `client-${id}@inquiry.test`
    const mail = { ...(direction === 'in' ? { from: client, to: 'hello@fjordanglers.com' } : { to: client }), headers: { 'In-Reply-To': `<nobody-has-${id}@mail.test>` } }
    const { status, emailId } = await arrive(mail, failure)
    expect(status).toBe(500)
    expect(await storedAs(emailId)).toEqual([])
    expect(await unmatched(client)).toBe(0)
    expect(logged.join('\n')).not.toMatch(/not placed|unmatched list|@inquiry\.test/)
    expect((await arrive(mail, { emailId })).status).toBe(200)
    expect((await arrive(mail, { emailId })).status).toBe(200)
    expect(await storedAs(emailId)).toEqual([{ inquiry_id: id }])
    expect(await unmatched(client)).toBe(0)
  })

  it.each<[string, () => string, Parameters<typeof arrive>[1]]>([
    ['the guide’s open clients', () => `<nobody-has-${run}@mail.test>`, byGuide],
    ['the guide, for a mail in a client’s thread', () => `<thread-lost-${run}@mail.test>`, byGuide],
    ['the client of the thread', () => `<thread-lost-${run}@mail.test>`, { database: 'select=angler_email' }],
  ])('RED: our mail to a guide, reading %s fails', async (_what, cites, failure) => {
    const email = `lost-${randomUUID()}@guide.test`
    const lost = await guide('Lost Testson', email)
    const id = await inquiry({ assigned_guide_id: lost })
    await db.from('messages').insert({ inquiry_id: id, channel: 'email', direction: 'inbound', counterpart: 'angler', body: 'x', status: 'received', email_message_id: `<thread-lost-${run}@mail.test>` })
    const mail = { to: email, headers: { 'In-Reply-To': cites() } }
    const { status, emailId } = await arrive(mail, failure)
    expect(status).toBe(500)
    expect(await storedAs(emailId)).toEqual([])
    expect((await arrive(mail, { emailId })).status).toBe(200)
    expect(await storedAs(emailId)).toEqual([{ inquiry_id: id }])
    await db.from('messages').delete().eq('email_message_id', `<thread-lost-${run}@mail.test>`)
  })

  it('RED: an empty text beside a written HTML part is not a mail without text', async () => {
    const id = await inquiry()
    const { emailId } = await arrive({ to: `client-${id}@inquiry.test`, text: '', html: '<p>Hello <b>Ann</b></p>' })
    expect((await db.from('messages').select('body').eq('external_id', emailId).single()).data?.body).toContain('Hello Ann')
  })

  it.each(['in', 'out'])('a mail that was read and has no text is skipped with 200 (%s)', async direction => {
    const client = `client-${await inquiry()}@inquiry.test`
    const { status, emailId } = await arrive({ ...(direction === 'in' ? { from: client, to: 'hello@fjordanglers.com' } : { to: client }), text: '  ' })
    expect(status).toBe(200)
    expect(await storedAs(emailId)).toEqual([])
  })
})

describe('an address is an address, not a pattern', () => {
  it.each(['%', '_'])('RED: a sender or a recipient with "%s" does not match another client', async wildcard => {
    const id = await inquiry({ angler_email: `annaxk-${run}@client.test` })
    for (const mail of [{ from: `anna${wildcard}k-${run}@client.test`, to: 'hello@fjordanglers.com' }, { to: `anna${wildcard}k-${run}@client.test` }]) await arrive(mail)
    expect(await messagesOf(id)).toEqual([])
    await db.from('unmatched_messages').delete().like('from_identifier', `%-${run}@client.test`)
  })
})

describe('who may call the webhook', () => {
  let id: string
  beforeAll(async () => { id = await inquiry() })
  const signed = (emailId: string, { at = Date.now(), secret = SECRET, id: call = 'msg_1' } = {}) => {
    const timestamp = String(Math.floor(at / 1000))
    const body = JSON.stringify({ type: 'email.received', data: { email_id: emailId, from: FA, to: ['copies@fjordanglers.com'], subject: 'About the trip' } })
    const signature = createHmac('sha256', Buffer.from(secret.replace('whsec_', ''), 'base64')).update(`${call}.${timestamp}.${body}`).digest('base64')
    return { 'svix-id': call, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` }
  }
  const call = async (headersFor: (emailId: string) => Record<string, string>) => {
    const emailId = `mail-${randomUUID()}`
    const { status } = await arrive({ to: `client-${id}@inquiry.test` }, { emailId, headers: headersFor(emailId) })
    return { status, stored: (await storedAs(emailId)).length }
  }
  const without = (headers: Record<string, string>, name: string) => Object.fromEntries(Object.entries(headers).filter(([key]) => key !== name))

  it('a call Resend signed just now is taken, also with a second signature beside it', async () => {
    env.RESEND_INBOUND_SECRET = SECRET
    expect(await call(e => signed(e))).toEqual({ status: 200, stored: 1 })
    expect(await call(e => ({ ...signed(e), 'svix-signature': `v1,AAAA ${signed(e)['svix-signature']}` }))).toEqual({ status: 200, stored: 1 })
  })

  it.each<[string, (emailId: string) => Record<string, string>]>([
    ['no signature headers', () => ({})],
    ['no id', e => without(signed(e), 'svix-id')],
    ['no timestamp', e => without(signed(e), 'svix-timestamp')],
    ['no signature', e => without(signed(e), 'svix-signature')],
    ['a signature under another secret', e => signed(e, { secret: `whsec_${Buffer.from('another').toString('base64')}` })],
    ['a signature of another body', () => signed('another-mail')],
    ['a signature ten minutes old', e => signed(e, { at: Date.now() - 600_000 })],
    ['a signature ten minutes ahead', e => signed(e, { at: Date.now() + 600_000 })],
    ['a timestamp that is no number', e => ({ ...signed(e), 'svix-timestamp': 'NaN' })],
  ])('RED: %s — refused, and the database has no new row', async (_what, headers) => {
    env.RESEND_INBOUND_SECRET = SECRET
    expect(await call(headers)).toEqual({ status: 401, stored: 0 })
  })

  it('RED: production without a secret refuses every call', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      expect(await call(e => signed(e))).toEqual({ status: 401, stored: 0 })
    } finally { vi.unstubAllEnvs() }
  })
})
