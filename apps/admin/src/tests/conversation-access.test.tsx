/**
 * Conversations from screenshots and "New inquiry" (FA-A.37): who may call the actions, against the real
 * local Auth and database, and what a wrong input does. The site, which holds the AI key, is faked.
 * Also: which day a screenshot was taken, as the browser reads it.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { env } from '@fa/db/env'
import { createServiceClient } from '@fa/db/server'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { signIn } from '@/actions/auth'
import { addInquiryEmail, addToConversation, compareConversation, createInquiry, readScreenshots } from '@/actions/conversations'
import { takenOnOf } from '@/lib/shrink-screenshots'

const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026', id: '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03' }
const OWNER = { email: 'admin@seed.test', password: 'seed-admin-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
const db = createServiceClient()
const { ids: [inquiry], remove } = await createTestInquiries([{ row: { angler_name: 'Access Client', angler_email: null, angler_phone: '+447700900111', status: 'qualifying' } }])
const made: string[] = []
afterAll(async () => { await remove(); await db.from('inquiries').delete().in('id', made) })

const conversation = {
  channel: 'whatsapp', contact: { name: null, phone: null, email: null, instagram: null }, trip: { country: null, dates: [], people: null },
  messages: [{ from: 'client', text: 'Hello', day: '2026-12-10', time: '14:02', check: false, cut: false }],
}
const site = vi.fn<(url: string, body: FormData) => Response>()
const realFetch = globalThis.fetch
beforeEach(() => {
  jar.clear()
  vi.clearAllMocks()
  env.PANEL_SITE_SECRET = 'test-secret-for-the-conversations-001'
  env.PUBLIC_SITE_URL = 'http://localhost:9'
  site.mockImplementation(() => Response.json(conversation))
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!)) return realFetch(input, init)
    return Promise.resolve().then(() => site(url, init?.body as FormData))
  })
})
afterEach(() => { vi.unstubAllGlobals() })

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}
function screens(count = 1, bytes = 10) {
  const form = new FormData()
  for (let i = 0; i < count; i++) {
    form.append('screenshot', new File([new Uint8Array(bytes)], 'Anna Example.jpg'))
    form.append('takenOn', '2026-12-23')
  }
  return form
}
const newInquiry = (over: object = {}) => {
  const id = randomUUID()
  made.push(id)
  return {
    id, name: 'Created Here', email: '', phone: '', instagram: `created.${id.slice(0, 8)}`, country: '', dates: [], people: null,
    origin: null, receivedOn: '2026-12-01', message: '', conversation: null, anyway: false, ...over,
  }
}
const add = (over: object = {}) => ({ inquiryId: inquiry, channel: 'whatsapp', messages: conversation.messages, ...over })
async function rowsOf(id: string) {
  const [i, m, e] = await Promise.all([
    db.from('inquiries').select('angler_email').eq('id', id), db.from('messages').select('id').eq('inquiry_id', id), db.from('inquiry_events').select('id').eq('inquiry_id', id),
  ])
  return [i.data, m.data?.length, e.data?.length]
}

describe('RED: outside the team nothing is read, asked or written', () => {
  const calls = [
    ['readScreenshots', () => readScreenshots(screens())],
    ['compareConversation', () => compareConversation({ inquiryId: inquiry, messages: conversation.messages })],
    ['addToConversation', () => addToConversation(add())],
    ['createInquiry', () => createInquiry({ ...newInquiry(), id: 'a3700000-0000-4000-8000-0000000000aa' })],
    ['addInquiryEmail', () => addInquiryEmail({ inquiryId: inquiry, email: 'x@access.test' })],
  ] as const
  it.each(calls.flatMap(([name, call]) => [[name, 'without a session', call, null], [name, 'as an angler', call, ANGLER]] as const))('%s %s', async (_name, _who, call, person) => {
    const before = await rowsOf(inquiry)
    if (person != null) await signInAs(person)
    await expect(call()).rejects.toThrow()
    expect(site).not.toHaveBeenCalled()
    expect(await rowsOf(inquiry)).toEqual(before)
    expect((await rowsOf('a3700000-0000-4000-8000-0000000000aa'))[0]).toEqual([])
  })
})

describe('the team', () => {
  it.each([['staff', STAFF], ['the owner', OWNER]] as const)('%s reads: the site gets the pictures without their names, and who asks', async (_name, person) => {
    await signInAs(person)
    const form = screens(2)
    form.append('actorId', 'somebody-else')
    form.append('inquiryId', inquiry)
    expect(await readScreenshots(form)).toMatchObject({ ok: true, conversation, proposal: { best: null, choices: [] }, known: [] })
    const [url, body] = site.mock.calls[0]
    expect(url).toBe('http://localhost:9/api/conversation-read')
    expect([...new Set(body.keys())]).toEqual(['actorId', 'screenshot', 'takenOn'])
    expect(body.getAll('actorId')).toHaveLength(1)
    expect(body.getAll('actorId')).not.toContain('somebody-else')
    expect(body.getAll('screenshot').map(f => (f as File).name)).toEqual(['screenshot', 'screenshot'])
  })

  it('RED: eleven screenshots, too many bytes or none never reach the site', async () => {
    await signInAs(STAFF)
    expect(await readScreenshots(screens(11))).toEqual({ ok: false, message: 'You can add up to 10 screenshots at once.' })
    expect(await readScreenshots(screens(5, 900_000))).toMatchObject({ ok: false })
    expect(await readScreenshots(screens(0))).toMatchObject({ ok: false })
    expect(await readScreenshots('x')).toMatchObject({ ok: false })
    expect(site).not.toHaveBeenCalled()
  })

  it('RED: an answer that is not a conversation is "Could not read", and its text is not logged', async () => {
    await signInAs(STAFF)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    site.mockImplementation(() => Response.json({ ...conversation, inquiryId: inquiry, contact: 'Secret Person' }))
    expect(await readScreenshots(screens())).toEqual({ ok: false, message: 'Could not read this screenshot.' })
    expect(JSON.stringify(error.mock.calls)).not.toContain('Secret Person')
  })

  it('RED: screenshots of more than one person: that message, and nothing is written', async () => {
    await signInAs(STAFF)
    const before = await rowsOf(inquiry)
    const all = async () => (await db.from('inquiries').select('id', { count: 'exact', head: true }).eq('angler_phone', '+447700900111')).count
    const people = await all()
    site.mockImplementation(() => Response.json({ error: 'x' }, { status: 422 }))
    expect(await readScreenshots(screens(2))).toEqual({ ok: false, message: 'These screenshots show more than one person. Add one conversation at a time.' })
    site.mockImplementation(() => Response.json({ error: 'x' }, { status: 502 }))
    expect(await readScreenshots(screens(2))).toEqual({ ok: false, message: 'Could not read this screenshot.' })
    expect(await rowsOf(inquiry)).toEqual(before)
    expect(await all()).toBe(people)
  })

  it('adds, and says how many', async () => {
    await signInAs(STAFF)
    expect(await addToConversation(add())).toEqual({ ok: true, name: 'Access Client', added: 1, phaseOk: true })
    expect(await addToConversation(add())).toMatchObject({ ok: true, added: 0 })
  })

  it.each<[string, object]>([
    ['a message without a date', { messages: [{ ...conversation.messages[0], day: null }] }], ['a blank message', { messages: [{ ...conversation.messages[0], text: '  ' }] }],
    ['no message', { messages: [] }], ['another channel', { channel: 'email' }], ['not an id', { inquiryId: 'x' }],
  ])('RED: %s is not added', async (_name, over) => {
    await signInAs(STAFF)
    const before = await rowsOf(inquiry)
    expect(await addToConversation(add(over))).toMatchObject({ ok: false })
    expect(await rowsOf(inquiry)).toEqual(before)
  })

  it.each<[string, object, string]>([
    ['no contact', { instagram: '' }, 'Enter an e-mail, a phone number or an Instagram name.'], ['blank contacts', { instagram: ' ', phone: '  ' }, 'Enter an e-mail, a phone number or an Instagram name.'],
    ['no name', { name: ' ' }, 'Enter a name.'], ['a wrong e-mail', { email: 'anna' }, 'This e-mail address is not valid.'],
    ['a wrong Instagram name', { instagram: 'Anna Example' }, 'This Instagram name is not valid.'], ['a country that is not on the list', { country: 'Atlantis' }, 'Not saved: this value is not valid.'],
    ['a day in the future', { receivedOn: '2099-01-01' }, 'A date cannot be in the future.'],
  ])('RED: %s makes no inquiry', async (_name, over, message) => {
    await signInAs(STAFF)
    const input = newInquiry(over)
    expect(await createInquiry(input)).toEqual({ ok: false, message })
    expect((await rowsOf(input.id))[0]).toEqual([])
  })

  it('the same contact: says who has it; "anyway" makes a second one; the same form twice makes one', async () => {
    await signInAs(STAFF)
    const input = newInquiry({ instagram: '', phone: '07700 900111' })
    const answer = await createInquiry({ ...input, phone: '+44 7700 900111' })
    expect(answer).toMatchObject({ ok: false, message: null, exists: [{ id: inquiry, name: 'Access Client' }] })
    expect((await rowsOf(input.id))[0]).toEqual([])
    const sure = { ...input, phone: '+44 7700 900111', anyway: true }
    expect(await createInquiry(sure)).toMatchObject({ ok: true, id: input.id })
    expect(await createInquiry(sure)).toMatchObject({ ok: true, id: input.id })
  })

  it('an e-mail is added once, never replaced', async () => {
    await signInAs(STAFF)
    expect(await addInquiryEmail({ inquiryId: inquiry, email: 'nonsense' })).toMatchObject({ ok: false })
    expect(await addInquiryEmail({ inquiryId: inquiry, email: 'first@access.test' })).toEqual({ ok: true })
    expect(await addInquiryEmail({ inquiryId: inquiry, email: 'second@access.test' })).toMatchObject({ ok: false, reason: 'stale' })
    expect((await rowsOf(inquiry))[0]).toEqual([{ angler_email: 'first@access.test' }])
  })
})

describe('the day a screenshot was taken', () => {
  const now = Date.parse('2026-12-23T12:00:00Z')
  const saved = Date.parse('2026-12-22T12:00:00Z')
  it.each([
    ['Screenshot_20261220-180311.png', '', '2026-12-20'], ['Screenshot 2026-12-21 at 18.03.11.png', '', '2026-12-21'], ['WhatsApp Image 2026-12-19 at 10.00.00.jpeg', '', '2026-12-19'],
    ['IMG_1234.PNG', 'xx2026:12:18 18:03:11xx', '2026-12-18'], ['IMG_1234.PNG', '', '2026-12-22'], ['order-120261220555.png', '', '2026-12-22'],
    ['Screenshot_20991231-1200.png', '', '2026-12-22'],
  ])('%s', (name, inside, day) => {
    expect(takenOnOf(name, inside, saved, now)).toBe(day)
  })
  it('is never in the future', () => {
    expect(takenOnOf('a.png', '', Date.parse('2027-05-01T00:00:00Z'), now)).toBe('2026-12-23')
  })
})
