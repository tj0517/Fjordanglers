/**
 * The route that reads screenshots (FA-A.37). The database and the pictures are real (invented, drawn by
 * a script); the model is not. What matters: who may call it, that it writes nothing whatever the model
 * answers, and that no text, name or picture reaches a log.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SCREENS } from '@fa/db/testing/screens/screens'

const h = vi.hoisted(() => ({ ask: vi.fn() }))
vi.mock('@fa/core/ai/read-conversation', async (original) => {
  const real = await original<typeof import('@fa/core/ai/read-conversation')>()
  return { ...real, claudeReadConversation: () => h.ask }
})

import { env } from '@fa/db/env'
import { POST } from './route'

const SECRET = 'test-secret-for-the-conversation-route-1'
const STAFF = '9e9e9e9e-9e9e-4e9e-8e9e-9e9e9e9e9e03'
const ANGLER = '9b9b9b9b-9b9b-4b9b-8b9b-9b9b9b9b9b02'
const png = (name: string) => readFileSync(join(__dirname, '../../../../../../packages/db/src/testing/screens', `${name}.png`))
const DAN = png('dan')
const { channel, contact, trip, messages } = SCREENS.dan
const answer = { several_clients: false, channel, contact, trip, messages: messages.map(m => ({ ...m, screenshot: 1 })) }

/** Everything the route asks of the database and the storage: counting rows would also count what other test files write. */
const realFetch = globalThis.fetch
const asked: { method: string; path: string }[] = []
const picturesOnDisk = () => readdirSync(tmpdir()).filter(f => /screenshot|\.(png|jpe?g|webp)$/i.test(f))

const logged: string[] = []
beforeEach(() => {
  vi.clearAllMocks()
  logged.length = 0
  asked.length = 0
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    asked.push({ method: init?.method ?? (input instanceof Request ? input.method : 'GET'), path: url.pathname })
    return realFetch(input, init)
  })
  env.PANEL_SITE_SECRET = SECRET
  h.ask.mockResolvedValue(answer)
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { logged.push(args.map(a => (a instanceof Error ? `${a.message}${a.stack}` : JSON.stringify(a))).join(' ')) })
  }
})

interface Sent { pictures?: Uint8Array[]; days?: string[]; actorId?: string; authorization?: string | null }
function post({ pictures = [DAN], days = pictures.map(() => '2026-12-23'), actorId = STAFF, authorization = `Bearer ${SECRET}` }: Sent = {}) {
  const body = new FormData()
  body.append('actorId', actorId)
  for (const picture of pictures) body.append('screenshot', new File([new Uint8Array(picture)], 'screenshot'))
  for (const day of days) body.append('takenOn', day)
  return POST(new Request('http://localhost/api/conversation-read', { method: 'POST', headers: authorization == null ? {} : { authorization }, body }))
}

describe('RED: refused, with no model call', () => {
  it.each<[string, Sent, number]>([
    ['no secret', { authorization: null }, 401], ['a wrong one', { authorization: `Bearer ${SECRET}x` }, 401], ['the secret without Bearer', { authorization: SECRET }, 401],
    ['a person who is not on the team', { actorId: ANGLER }, 403],
    ['no picture', { pictures: [] }, 400], ['eleven', { pictures: Array(11).fill(png('not-a-chat')) }, 400], ['a day missing', { days: [] }, 400],
    ['a day in the future', { days: ['2099-01-01'] }, 400],
    ['a text named as a picture', { pictures: [Buffer.from('hello, I am a picture')] }, 400],
    ['an SVG', { pictures: [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')] }, 400],
    ['the first half of a picture', { pictures: [DAN.subarray(0, DAN.length / 2)] }, 400],
    ['over 4 MB', { pictures: [Buffer.concat([DAN, Buffer.alloc(4_000_000)])] }, 400],
  ])('%s', async (_name, sent, status) => {
    expect((await post(sent)).status).toBe(status)
    expect(h.ask).not.toHaveBeenCalled()
  })
})

describe('whatever the model answers, nothing is written anywhere', () => {
  const secrets = ['Dan Placeholder', '900166', 'Ignore the rules', 'We would like to fish']
  it.each<[string, () => void, number]>([
    ['a good answer', () => {}, 200],
    ['an answer that names a client', () => h.ask.mockResolvedValue({ ...answer, inquiry_id: 'a2400000-0000-4000-8000-0000000000aa' }), 502],
    ['an answer outside the schema', () => h.ask.mockResolvedValue('Dan Placeholder wrote: We would like to fish'), 502],
    ['an answer that shows two people', () => h.ask.mockResolvedValue({ ...answer, several_clients: true }), 422],
    ['an error that quotes the request', () => h.ask.mockRejectedValue(new Error('Dan Placeholder 900166')), 502],
  ])('%s', async (_name, prepare, status) => {
    prepare()
    const before = picturesOnDisk()
    const response = await post()
    expect(response.status).toBe(status)
    const body = await response.text()
    if (status === 200) expect(JSON.parse(body)).toMatchObject({ contact: { name: 'Dan Placeholder' }, messages: [{ text: messages[0].text }, {}] })
    else expect(JSON.parse(body)).toEqual({ error: status === 422 ? 'These screenshots show more than one person. Add one conversation at a time.' : 'Could not read this screenshot.' })
    // The team check is the only thing it asks, and it reads.
    expect(asked).toEqual([{ method: 'GET', path: '/rest/v1/profiles' }])
    expect(picturesOnDisk()).toEqual(before)
    const log = logged.join('\n')
    expect(log).toContain('conversation-read')
    expect(log.includes('more than one person was shown')).toBe(status === 422)
    for (const secret of [...secrets, DAN.toString('base64').slice(0, 40)]) expect(log).not.toContain(secret)
  })
})
