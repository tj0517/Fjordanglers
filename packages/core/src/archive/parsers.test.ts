/** The parsers on invented samples of every format (FA-A.13). No database. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { packExport } from './pack'
import { readExport, unpack } from './read-export'
import { nameFits } from './text'
import { parseWhatsApp } from './whatsapp'
import type { ParsedConversation } from './types'

const OWN = { names: ['Tymon Example', 'Krzysztof Example'], emails: ['krzysztof@example.org'] }
const sample = (name: string) => new Uint8Array(readFileSync(resolve(__dirname, '__samples__', name)))
/** What a person does: choose a file; the browser packs it, the server reads it. */
async function upload(name: string, content: Uint8Array | Record<string, Uint8Array>) {
  const bytes = content instanceof Uint8Array ? content : zipSync(content)
  const packed = await packExport(new File([new Uint8Array(bytes)], name))
  return readExport(name, new Uint8Array(await packed.arrayBuffer()), OWN)
}
const brief = (c: ParsedConversation) => c.messages.map(m => [m.direction, m.at.toISOString(), m.text, m.media.join()])

describe('WhatsApp', () => {
  it('Android, American dates: multi-line, two identical messages, photo traces, system and deleted lines out', async () => {
    const { channel, conversations: [chat] } = await upload('WhatsApp Chat with Torvald Quillfeather (1).txt', sample('whatsapp-android-en.txt'))
    expect([channel, chat.title, chat.isGroup, chat.hints.names]).toEqual(['whatsapp', 'Torvald Quillfeather', false, ['Torvald Quillfeather']])
    expect(brief(chat)).toEqual([
      ['inbound', '2026-09-07T08:15:00.000Z', 'Morning! The river is up\nbut clearing by noon.\n\nPrice for two: 1100 NZD', ''],
      ['outbound', '2026-09-07T08:16:00.000Z', 'ok', ''],
      ['outbound', '2026-09-07T08:16:00.000Z', 'ok', ''],
      ['inbound', '2026-09-07T20:20:00.000Z', '', 'media'],
      ['inbound', '2026-09-13T06:01:00.000Z', 'The boat', 'photo'],
      ['outbound', '2026-09-13T06:03:00.000Z', 'Thanks: see you at 9', ''],
    ])
  })

  it('iPhone, Polish dates, in a zip with media: the name comes from the zip, only the text is uploaded', async () => {
    const content = { '_chat.txt': sample('whatsapp-ios-pl.txt'), '00000003-PHOTO-2026-09-07-10-16-01.jpg': new Uint8Array(5000) }
    const packed = await packExport(new File([new Uint8Array(zipSync(content))], 'WhatsApp Chat - Łukasz Żółw.zip'))
    expect([...unpack(new Uint8Array(await packed.arrayBuffer())).keys()]).toEqual(['_chat.txt'])

    const { conversations: [chat] } = await upload('WhatsApp Chat - Łukasz Żółw.zip', content)
    expect([chat.title, chat.isGroup]).toEqual(['Łukasz Żółw', false])
    expect(brief(chat)).toEqual([
      ['inbound', '2026-09-07T08:15:32.000Z', 'Cześć! Sezon zaczyna się w maju 🎣\ndruga linia: ważne', ''],
      ['inbound', '2026-09-07T08:16:01.000Z', '', 'photo'],
      ['inbound', '2026-09-07T08:16:40.000Z', '', 'voice'],
      ['outbound', '2026-09-07T08:17:00.000Z', 'Dzięki, jasne', ''],
    ])
  })

  it('a group is a group, even when only two people wrote', async () => {
    const { conversations: [chat] } = await upload('Czat WhatsApp z Wyprawa Islandia.txt', sample('whatsapp-group.txt'))
    expect([chat.isGroup, chat.title, chat.hints.names, chat.messages.length]).toEqual([true, 'Wyprawa Islandia', [], 2])
    const silent = parseWhatsApp('13.09.2026, 18:01 - Ann: Hi\n13.09.2026, 18:02 - Bob: Hi', ['WhatsApp Chat with Trip.txt'], OWN)
    expect(silent.isGroup).toBe(true)
  })

  it.each([
    ['day first, told by a 13th', '07/09/2026, 10:15 - A: x\n13/09/2026, 10:15 - A: y', '2026-09-07'],
    ['month first, told by a 13th', '09/07/2026, 10:15 - A: x\n09/13/2026, 10:15 - A: y', '2026-09-07'],
    ['day first, because the other way time goes back', '05/02/2026, 10:15 - A: x\n01/03/2026, 10:15 - A: y', '2026-02-05'],
    ['year first', '2026-09-07, 10:15 - A: x', '2026-09-07'],
    ['New Zealand: day first with small am/pm', '7/09/2026, 10:15 am - A: x', '2026-09-07'],
    ['American, narrow space before AM', '9/7/26, 10:15\u202fAM - A: x', '2026-09-07'],
  ])('dates: %s', (_what, text, day) => {
    expect(parseWhatsApp(text, ['x.txt'], OWN, new Date('2026-12-20')).messages[0].at.toISOString()).toBe(`${day}T${day.includes('-02-') ? '09' : '08'}:15:00.000Z`)
  })

  it('a file renamed by a person: the side is told by our own name; unknown sides stay unknown', () => {
    const text = '07.09.2026, 10:15 - Torvald: Hi\n07.09.2026, 10:16 - Tymon Example: Hi'
    expect(parseWhatsApp(text, ['export.txt'], OWN).title).toBe('Torvald')
    const strangers = parseWhatsApp(text.replace('Tymon Example', 'T'), ['export.txt'], OWN)
    expect([strangers.hints.names, strangers.messages.map(m => m.direction)]).toEqual([[], [null, null]])
  })
})

describe('Instagram and Messenger', () => {
  it('Instagram zip: the broken text is put back, media leave a trace, the rest of the account is not uploaded', async () => {
    const root = 'your_instagram_activity/messages/inbox'
    const second = JSON.parse(Buffer.from(sample('instagram-thread.json')).toString()) as { messages: unknown[] }
    second.messages = [{ sender_name: 'FjordAnglers', timestamp_ms: 1788775000000, content: 'older part' }]
    const { channel, conversations } = await upload('export.zip', {
      [`${root}/lucjadab_17800000000000001/message_1.json`]: sample('instagram-thread.json'),
      [`${root}/lucjadab_17800000000000001/message_2.json`]: strToU8(JSON.stringify(second)),
      [`${root}/lucjadab_17800000000000001/photos/1.jpg`]: new Uint8Array(100),
      'personal_information/personal_information/account.json': strToU8('{"private":true}'),
    })
    expect([channel, conversations.length]).toEqual(['instagram', 1])
    const [chat] = conversations
    expect([chat.title, chat.matchKey, chat.isGroup, chat.hints.instagram]).toEqual(['Łucja Dąb', 'lucjadab_17800000000000001', false, ['lucjadab']])
    expect(chat.messages.map(m => [m.direction, m.text, m.media.join()])).toEqual([
      ['outbound', 'older part', ''], ['outbound', 'Hello', ''], ['inbound', 'Cześć, ile kosztuje dzień? 🐟', ''], ['inbound', '', 'photo'], ['inbound', '', 'voice'],
    ])
  })

  it('Messenger: one JSON, the platform told by the file name; without any sign the file is refused', async () => {
    const { channel, conversations: [chat] } = await upload('facebook-jonas.json', sample('messenger-thread.json'))
    expect([channel, chat.title]).toEqual(['messenger', 'Jónas Örn'])
    expect(chat.messages.map(m => [m.direction, m.text])).toEqual([['inbound', 'Áin er góð í júlí'], ['outbound', 'Takk\nhttps://example.com/river']])
    await expect(upload('message_1.json', sample('messenger-thread.json'))).rejects.toMatchObject({ code: 'which_platform' })
  })
})

describe('e-mail', () => {
  it('mbox: one conversation per main person, drafts out, the attachment a trace without its bytes', async () => {
    const packed = await packExport(new File([new Uint8Array(sample('mailbox.mbox'))], 'All mail.mbox'))
    const [text] = [...unpack(new Uint8Array(await packed.arrayBuffer())).values()].map(b => Buffer.from(b).toString())
    expect(text).toContain('filename="river.jpg"')
    expect(text).not.toContain('/9j/')

    const { channel, conversations, unreadable } = await upload('All mail.mbox', sample('mailbox.mbox'))
    expect([channel, unreadable]).toEqual(['email', []])
    expect(conversations.map(c => [c.matchKey, c.title, c.messages.length])).toEqual([['lucja@example.com', 'Łucja Dąb', 1], ['torvald@example.com', 'Torvald Quillfeather', 1]])
    const [[inbound], [outbound]] = conversations.map(c => c.messages)
    expect(inbound).toMatchObject({ direction: 'inbound', subject: 'Wyprawa na łososia', media: ['photo'], externalId: '<in-1@example.com>' })
    expect(inbound.text).toContain('ile kosztuje tydzień dla dwóch osób?')
    expect(inbound.text).toContain('\nFrom zeszłego roku')
    expect(outbound).toMatchObject({ direction: 'outbound', text: 'Are you free in May?\nT & K' })
  })

  it('zip of .eml in folders, an old Polish encoding; a damaged mail is reported, not lost in silence', async () => {
    const { conversations, unreadable } = await upload('zoho.zip', { 'Inbox/Guides/1.eml': sample('mail-latin2.eml'), 'Inbox/2.eml': strToU8('not a mail') })
    expect(conversations.map(c => [c.title, c.messages[0].text])).toEqual([['Jan K', 'Zażółć gęślą jaźń']])
    expect(unreadable).toEqual(['1 e-mail without a date or a sender'])
  })
})

describe('iMessage', () => {
  it('the Mac script reads a chat.db read-only; its file is read on upload', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fa-imessage-'))
    try {
      const [db, out] = [join(dir, 'chat.db'), join(dir, 'out.json')]
      execFileSync('python3', ['-I', resolve(__dirname, '__samples__/make-chat-db.py'), db])
      const before = readFileSync(db)
      const printed = execFileSync('python3', [resolve(__dirname, '../../../../scripts/imessage/export.py'), '--db', db, '--out', out], { encoding: 'utf8' })
      expect(printed).toMatch(/^2 conversations, 6 messages/)
      expect(readFileSync(db).equals(before)).toBe(true)

      const { channel, conversations: [one, group] } = await upload('imessage-export.json', new Uint8Array(readFileSync(out)))
      expect([channel, one.matchKey, one.isGroup, one.hints.phones]).toEqual(['imessage', '+64211234567', false, ['+64211234567']])
      expect(one.messages.map(m => [m.direction, m.at.toISOString(), m.text, m.media.join()])).toEqual([
        ['inbound', '2026-09-07T08:15:00.000Z', 'Kia ora', ''],
        ['outbound', '2026-09-07T08:16:00.000Z', 'Zażółć 🎣', ''],
        ['outbound', '2026-09-07T08:17:00.000Z', 'ż'.repeat(150), ''],
        ['inbound', '2026-09-07T08:18:00.000Z', '', 'photo'],
        ['inbound', '2026-09-07T08:19:00.000Z', 'by SMS', ''],
      ])
      expect([group.isGroup, group.hints.phones]).toEqual([true, []])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})

it('a guide profile is a document, not a message', async () => {
  const { channel, conversations: [profile] } = await upload('torvald-quillfeather.md', sample('torvald-quillfeather.md'))
  expect([channel, profile.messages, profile.hints.names]).toEqual(['profile', [], ['torvald-quillfeather', 'Torvald Quillfeather — guide profile']])
  expect(profile.document).toContain('Taupō')
})

describe('RED: files that are refused', () => {
  it.each([
    ['a PDF', 'offer.pdf', strToU8('%PDF-1.7')],
    ['a text that is no conversation', 'notes.txt', strToU8('just some notes')],
    ['another JSON', 'package.json', strToU8('{"name":"x"}')],
    ['a broken JSON', 'message_1.json', strToU8('{"participants":[')],
    ['a zip of photos', 'photos.zip', { 'a.jpg': new Uint8Array(10) }],
    ['a Meta export downloaded as HTML', 'instagram.zip', { 'your_instagram_activity/messages/inbox/x_1/message_1.html': strToU8('<html>') }],
  ])('%s: unknown format', async (_what, name, content) => {
    await expect(upload(name, content)).rejects.toMatchObject({ code: 'unknown_format' })
  })

  it.each(['../../etc/cron.d/x.txt', '/x.txt', 'a\\..\\x.txt'])('a path that climbs out of the zip (%s)', async (path) => {
    expect(() => unpack(zipSync({ [path]: strToU8('x') }))).toThrow('unsafe_zip')
  })

  it('a zip bomb is stopped while it unpacks, whatever its headers say', () => {
    const bomb = zipSync({ 'a.txt': new Uint8Array(20_000_000) })
    expect(bomb.length).toBeLessThan(100_000)
    expect(() => unpack(bomb, 1_000_000)).toThrow('too_large')
  })
})

it.each([
  ['Torvald', 'Torvald Quillfeather', true], ['torvald quillfeather', 'Torvald Quillfeather', true], ['Torvald Quillfeather NZ 🎣', 'Torvald Quillfeather', true], ['Lukasz', 'Łukasz Żółw', true],
  ['Torv', 'Torvald Quillfeather', false], ['Torvald Smith', 'Torvald Quillfeather', false], ['Torvald Quillfeather', 'Torvald', false], ['T', 'T Quillfeather', false], ['🎣', 'Torvald Quillfeather', false], ['2026', 'Trip 2026', false],
])('name %s fits %s: %s', (exported, person, fits) => { expect(nameFits(exported, person)).toBe(fits) })
