/**
 * A mailbox export: one .mbox file, or .eml files. One conversation per person: the sender, or for our
 * own mail the first addressee (tj, 2026-12-20) — also when others are in copy.
 */
import PostalMime from 'postal-mime'
import { EMAIL_ADDRESS, plainSpaces } from './text'
import type { MediaKind, OwnIdentity, ParsedConversation, ParsedMessage } from './types'

const OWN_DOMAIN = /@(?:[\w-]+\.)*fjordanglers\.com$/
const NEWLINE = 10

export const isMbox = (bytes: Uint8Array): boolean => /^From \S+.*\d{4}/.test(Buffer.from(bytes.subarray(0, 300)).toString('latin1').split('\n')[0])

/** The messages of an .mbox, cut at the "From " lines that follow an empty line. */
export function* splitMbox(bytes: Uint8Array): Generator<Uint8Array> {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let start = -1
  for (let at = 0; at !== -1 && at < buffer.length;) {
    const lineEnd = buffer.indexOf(NEWLINE, at)
    const line = buffer.subarray(at, lineEnd === -1 ? buffer.length : lineEnd).toString('latin1')
    if (/^From \S+.*\d{4}/.test(line)) {
      if (start !== -1) yield buffer.subarray(start, at)
      start = lineEnd === -1 ? buffer.length : lineEnd + 1
    }
    // The next candidate is found natively; mail bodies are not walked line by line.
    const next = buffer.indexOf('\nFrom ', Math.max(at, (lineEnd === -1 ? buffer.length : lineEnd) - 1))
    at = next === -1 ? -1 : next + 1
    while (at > 0 && !/(^|\n)\r?\n$/.test(buffer.subarray(Math.max(0, at - 3), at).toString('latin1'))) {
      const further = buffer.indexOf('\nFrom ', at)
      at = further === -1 ? -1 : further + 1
    }
  }
  if (start !== -1 && start < buffer.length) yield buffer.subarray(start)
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" }

function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/gi, (_, e: string) => ENTITIES[e.toLowerCase()] ?? '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

function kindOf(mime: string): MediaKind {
  if (mime.startsWith('image/')) return 'photo'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'voice'
  return 'file'
}

interface Mail { address: string; name: string; message: ParsedMessage }

/** Null = a draft, or a mail without a date or an address. `reason` goes into the report. */
async function readMail(source: Uint8Array, own: OwnIdentity): Promise<Mail | { reason: 'draft' | 'unreadable' }> {
  const mail = await PostalMime.parse(source)
  const header = (name: string) => mail.headers.find(h => h.key === name)?.value ?? ''
  // Drafts were never sent; Gmail puts them into its export.
  if (/(^|,)\s*(drafts|wersje robocze)\s*(,|$)/i.test(header('x-gmail-labels'))) return { reason: 'draft' }

  const people = (list: typeof mail.to) => (list ?? []).flatMap(a => a.group ?? [a])
    .map(a => ({ address: (a.address ?? '').trim().toLowerCase(), name: (a.name ?? '').trim() }))
    .filter(a => EMAIL_ADDRESS.test(a.address))
  const isOwn = (address: string) => OWN_DOMAIN.test(address) || own.emails.includes(address)

  const from = people(mail.from == null ? [] : [mail.from])[0]
  const at = mail.date == null ? null : new Date(mail.date)
  if (from == null || at == null || Number.isNaN(at.getTime())) return { reason: 'unreadable' }

  const outbound = isOwn(from.address)
  const addressees = [...people(mail.to), ...people(mail.cc), ...people(mail.bcc)]
  const other = outbound ? addressees.find(a => !isOwn(a.address)) ?? addressees[0] ?? from : from

  const text = mail.text != null && mail.text.trim() !== '' ? mail.text.trim() : htmlToText(mail.html ?? '')
  return {
    address: other.address, name: other.name,
    message: {
      author: outbound ? from.name || from.address : other.name || other.address,
      direction: outbound ? 'outbound' : 'inbound',
      at, text: text.replace(/\r\n/g, '\n').replace(/^>From /gm, 'From '),
      subject: mail.subject?.trim() || null,
      // A picture inside the text is a signature or a logo, not something they sent.
      media: mail.attachments.filter(a => a.disposition !== 'inline').map(a => kindOf(a.mimeType)),
      externalId: mail.messageId?.trim() || null,
    },
  }
}

export async function parseMail(sources: Iterable<Uint8Array>, own: OwnIdentity): Promise<{ conversations: ParsedConversation[]; unreadable: number }> {
  const byPerson = new Map<string, { name: string; messages: ParsedMessage[] }>()
  // One mail is in the export once per folder or label.
  const seen = new Set<string>()
  let unreadable = 0
  for (const source of sources) {
    const mail = await readMail(source, own).catch(() => ({ reason: 'unreadable' as const }))
    if ('reason' in mail) {
      if (mail.reason === 'unreadable') unreadable++
      continue
    }
    const { externalId } = mail.message
    if (externalId != null) {
      if (seen.has(externalId)) continue
      seen.add(externalId)
    }
    const person = byPerson.get(mail.address) ?? { name: '', messages: [] }
    if (person.name === '') person.name = mail.name
    person.messages.push(mail.message)
    byPerson.set(mail.address, person)
  }
  return {
    unreadable,
    conversations: [...byPerson].map(([address, { name, messages }]) => ({
      matchKey: address, title: name === '' ? address : name, isGroup: false, participants: [address], document: null,
      hints: { phones: [], emails: [address], instagram: [], names: name === '' || name.includes('@') ? [] : [name] },
      messages: messages.sort((a, b) => a.at.getTime() - b.at.getTime()),
    })),
  }
}

/** A mail without the older mails quoted under it: from the first sign of quoted history on, nothing is the sender's. */
export function withoutQuotedMail(text: string): string {
  const lines = text.split('\n')
  const quoted = lines.findIndex((line, i) =>
    /^\s*>/.test(line)
    || /^\s*-{4,}|^\s*_{4,}/.test(line)
    // "On … wrote:", which a long address breaks into two lines.
    || /^\s*(On|W dniu|Dnia|El|Am)\b.{5,}/.test(line) && [line, `${line} ${lines[i + 1] ?? ''}`].some(l => /(wrote|napisał\(?a?\)?|escribió|schrieb)[^:]*:\s*$/.test(l))
    || i > 0 && /^\s*(From|Od|Sent|Wysłano): /.test(line))
  return (quoted === -1 ? lines : lines.slice(0, quoted)).join('\n')
}

/**
 * What a mail says for itself, for comparing it with the copy in `messages`: without the subject our
 * webhook puts on top, without the quoted history, letters and digits only.
 */
export function mailCore(body: string, subject: string | null): string {
  const text = plainSpaces(body).replace(/\r\n/g, '\n').trimStart()
  const top = subject != null && text.startsWith(`**${subject}**`) ? text.slice(subject.length + 4)
    : /^\*\*[^\n]+\*\*\n\n/.test(text) ? text.replace(/^\*\*[^\n]+\*\*\n\n/, '') : text
  const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  const own = letters(withoutQuotedMail(top))
  return own === '' ? letters(top) : own
}
