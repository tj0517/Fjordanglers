/**
 * WhatsApp "Export chat": a text file, one line per message, with the date written the way the phone's
 * language writes it. iPhone: `[07.09.2026, 10:15:32] Torvald: text`; Android: `9/7/26, 10:15 AM - Torvald: text`.
 *
 * The file has no time zone. Times are read as Europe/Warsaw, where the founders' phones are.
 */
import { fileTitle, looksLikePhone, nameFits, plainSpaces } from './text'
import { ArchiveFormatError, type MediaKind, type OwnIdentity, type ParsedConversation, type ParsedMessage } from './types'

const DATE = String.raw`(\d{1,4})[./-] ?(\d{1,2})[./-] ?(\d{1,4})\.?`
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?: ?([AaPp])\.? ?[Mm]\.?)?`
const JOIN = String.raw`,? (?:(?:at|kl\.?|klo|o) )?`
const IOS = new RegExp(String.raw`^\[${DATE}${JOIN}${TIME}\] (.*)$`)
const ANDROID = new RegExp(String.raw`^${DATE}${JOIN}${TIME} - (.*)$`)

/** Lines the app writes about a group; a conversation that has one is a group. */
const GROUP_LINE = /\b(created|added|left|joined|removed)\b|group|grup|utworzył|dodał|opuścił|dołączył|usunął/i
const DELETED = /^(this message was deleted|you deleted this message|ta wiadomość została usunięta|usunięto tę wiadomość|usunąłeś tę wiadomość|usunęłaś tę wiadomość)\.?$/i
const OMITTED = /omitted|pomini|omitid|weggelassen|ausgelassen|omis|utelat|udelad/i
const EDITED = /\s*<(?:this message was edited|ta wiadomość została (?:zmieniona|edytowana)|wiadomość edytowana)>$/i

interface Line { parts: [number, number, number]; hour: number; minute: number; second: number; mark: 'a' | 'p' | null; lowerMark: boolean; yearFirst: boolean; rest: string }

/** The text after the date keeps its invisible marks: on an iPhone they tell the app's own lines from messages. */
function readHeader(raw: string): Line | null {
  const line = raw.replace(/^[\u200e\u200f\ufeff]+/, '').replace(/[\u00a0\u202f]/g, ' ')
  const m = IOS.exec(line) ?? ANDROID.exec(line)
  if (m == null) return null
  const [, a, b, c, h, min, s, mark, rest] = m
  return {
    parts: [Number(a), Number(b), Number(c)], yearFirst: a.length === 4,
    hour: Number(h), minute: Number(min), second: Number(s ?? 0),
    mark: mark == null ? null : mark.toLowerCase() === 'a' ? 'a' : 'p', lowerMark: mark === 'a' || mark === 'p',
    rest,
  }
}

type Order = 'dmy' | 'mdy' | 'ymd'

function calendarDay(line: Line, order: Order): [number, number, number] | null {
  const [a, b, c] = line.parts
  const [y, mo, d] = order === 'ymd' ? [a, b, c] : order === 'dmy' ? [c, b, a] : [c, a, b]
  const year = y < 100 ? 2000 + y : y
  const check = new Date(Date.UTC(year, mo - 1, d))
  return check.getUTCMonth() === mo - 1 && check.getUTCDate() === d ? [year, mo, d] : null
}

/** Day or month first? The file as a whole decides: impossible dates, dates in the future, dates going backwards. */
function dateOrder(lines: Line[], now: Date): Order {
  if (lines.every(l => l.yearFirst)) return 'ymd'
  const cost = (order: Order) => {
    let bad = 0
    let before = -Infinity
    for (const line of lines) {
      const day = calendarDay(line, order)
      const at = day == null ? null : Date.UTC(day[0], day[1] - 1, day[2])
      if (at == null || at > now.getTime() + 86_400_000) bad += 1000
      else { if (at < before) bad += 1; before = at }
    }
    return bad
  }
  const [dmy, mdy] = [cost('dmy'), cost('mdy')]
  if (dmy !== mdy) return dmy < mdy ? 'dmy' : 'mdy'
  // Still open: only the American format writes AM/PM in capitals.
  return lines.some(l => l.mark != null && !l.lowerMark) ? 'mdy' : 'dmy'
}

const WARSAW = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
})
const offsets = new Map<number, number>()

function warsawOffset(utc: number): number {
  const hour = Math.floor(utc / 3_600_000)
  const known = offsets.get(hour)
  if (known != null) return known
  const p = Object.fromEntries(WARSAW.formatToParts(hour * 3_600_000).map(x => [x.type, Number(x.value)]))
  const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - hour * 3_600_000
  offsets.set(hour, offset)
  return offset
}

/** The moment a Warsaw clock shows this time; `wall` is the time as if it were UTC. */
export const warsawInstant = (wall: number): number => wall - warsawOffset(wall - warsawOffset(wall))

function instant(line: Line, order: Order): Date | null {
  const day = calendarDay(line, order)
  if (day == null) return null
  const hour = line.mark == null ? line.hour : (line.hour % 12) + (line.mark === 'p' ? 12 : 0)
  return new Date(warsawInstant(Date.UTC(day[0], day[1] - 1, day[2], hour, line.minute, line.second)))
}

function kindOf(text: string): MediaKind {
  const t = text.toLowerCase()
  if (/\.(jpe?g|png|heic|gif)\b|photo|image|grafik|obraz|zdjęci|\bgif\b/.test(t)) return 'photo'
  if (/\.webp\b|sticker|naklejk/.test(t)) return 'sticker'
  if (/\.(mp4|mov|3gp)\b|video|wideo|film/.test(t)) return 'video'
  if (/\.(opus|m4a|mp3|ogg|aac)\b|audio|ptt|dźwięk|głosow|voice/.test(t)) return 'voice'
  if (/\.vcf\b|contact|kontakt/.test(t)) return 'contact'
  if (/\.\w{2,5}\b|document|dokument/.test(t)) return 'file'
  return 'media'
}

/** Null = the app's own line, not something a person wrote. */
function readBody(raw: string): { text: string; media: MediaKind[] } | null {
  const appWrote = /^[\u200e\u200f]/.test(raw)
  const plain = plainSpaces(raw).replace(EDITED, '').trim()
  if (DELETED.test(plain)) return null

  // iPhone: `<attached: 00000012-PHOTO-….jpg>`, the word in the phone's language, after an optional caption.
  const attached = /<[^<>:]{2,30}: ?([^<>]+\.\w{2,5})>/.exec(plain)
  if (attached != null) return { text: plain.replace(attached[0], '').trim(), media: [kindOf(attached[1])] }

  const [first, ...caption] = plain.split('\n')
  const rest = caption.join('\n').trim()
  // Android: `IMG-20260907-WA0001.jpg (file attached)`, the caption on the next line.
  const file = /^(\S.*\.\w{2,5}) \([^()]{3,40}\)$/.exec(first)
  if (file != null) return { text: rest, media: [kindOf(file[1])] }
  if (/^<[^<>]{3,40}>$/.test(first) && (OMITTED.test(first) || /media/i.test(first))) return { text: rest, media: [kindOf(first.replace(/multimedia|media/gi, ''))] }
  if (appWrote && OMITTED.test(first) && first.length <= 60) return { text: rest, media: [kindOf(first)] }

  if (appWrote && /https?:\/\//.test(plain)) return { text: plain, media: ['location'] }
  if (appWrote && !/^(poll|ankieta)\b/i.test(plain)) return null
  return { text: plain, media: [] }
}

/** The contact's name from "WhatsApp Chat with Torvald Quillfeather.txt", "WhatsApp Chat - Torvald.zip", "Czat WhatsApp z Torvald.txt"… */
function titleFrom(names: string[]): string | null {
  for (const name of names) {
    const m = /whatsapp.*?(?: with | - | z(?:e)?(?: użytkownikiem)?:? | con | mit | avec | med )(.+)$/i.exec(plainSpaces(fileTitle(name)).replaceAll('_', ' '))
    if (m != null) return m[1].trim()
  }
  return null
}

const cleanAuthor = (s: string) => plainSpaces(s).replace(/^~ ?/, '').trim()

export const isWhatsAppText = (text: string): boolean => {
  const first = text.slice(0, 2000).split(/\r?\n/).find(l => plainSpaces(l).trim() !== '')
  return first != null && readHeader(first) != null
}

/** `fileNames`: the uploaded file and the text file inside it; the contact's name is only there. */
export function parseWhatsApp(text: string, fileNames: string[], own: OwnIdentity, now = new Date()): ParsedConversation {
  const raw: { line: Line; author: string | null; body: string }[] = []
  let groupLine = false

  for (const textLine of text.split(/\r?\n/)) {
    const line = readHeader(textLine)
    if (line == null) {
      const last = raw.at(-1)
      if (last != null) last.body += `\n${textLine}`
      continue
    }
    const at = line.rest.indexOf(': ')
    const named = at > 0 ? line.rest.slice(0, at) : /^[^:]{1,100}:$/.test(line.rest) ? line.rest.slice(0, -1) : null
    // `Torvald changed the subject to “Trip: May”` is not a message by "Torvald changed the subject to “Trip".
    const author = named == null || named.length > 100 || /["“”„]/.test(named) ? null : cleanAuthor(named)
    if (author == null && GROUP_LINE.test(line.rest)) groupLine = true
    raw.push({ line, author, body: author == null ? line.rest : line.rest.slice((named ?? '').length + 2) })
  }
  if (raw.length === 0) throw new ArchiveFormatError('unknown_format')

  const order = dateOrder(raw.map(r => r.line), now)
  const written: { author: string; at: Date; text: string; media: MediaKind[] }[] = []
  for (const { line, author, body } of raw) {
    if (author == null) continue
    const read = readBody(body)
    if (read == null) {
      // An iPhone writes the app's lines under somebody's name, too.
      if (GROUP_LINE.test(plainSpaces(body))) groupLine = true
      continue
    }
    const at = instant(line, order)
    if (at == null || (read.text === '' && read.media.length === 0)) continue
    written.push({ author, at, ...read })
  }
  if (written.length === 0) throw new ArchiveFormatError('empty')

  const authors = [...new Set(written.map(m => m.author))]
  const fromFile = titleFrom(fileNames)
  const isOwn = (name: string) => own.names.some(mine => nameFits(name, mine))
  const same = (a: string, b: string) => a === b || nameFits(a, b) || (looksLikePhone(a) && a.replace(/\D/g, '') === b.replace(/\D/g, ''))

  let other: string | null = null
  if (fromFile != null) {
    const exact = authors.filter(a => a === fromFile)
    const fitting = exact.length > 0 ? exact : authors.filter(a => same(a, fromFile))
    if (fitting.length === 1) other = fitting[0]
  } else if (authors.length <= 2) {
    const strangers = authors.filter(a => !isOwn(a))
    const inFileName = authors.filter(a => fileNames.some(f => nameFits(fileTitle(f).replace(/chat|czat/gi, ' '), a)))
    if (strangers.length === 1) other = strangers[0]
    else if (inFileName.length === 1) other = inFileName[0]
  }

  const isGroup = groupLine || authors.length > 2 || (fromFile != null && authors.length === 2 && other == null)
  const title = fromFile ?? other ?? authors.join(', ')
  const ownKnown = authors.some(isOwn)
  const direction = (author: string): ParsedMessage['direction'] => {
    if (isGroup) return isOwn(author) ? 'outbound' : ownKnown ? 'inbound' : null
    if (other != null) return author === other ? 'inbound' : 'outbound'
    return fromFile != null ? 'outbound' : null
  }

  // Both names when neither is known to be ours: no guess, it waits on the list.
  const named = isGroup || (fromFile == null && other == null) ? [] : [title]
  return {
    matchKey: null, title, isGroup,
    participants: authors.filter(a => direction(a) !== 'outbound'),
    hints: {
      phones: named.filter(looksLikePhone), emails: [], instagram: [],
      names: named.filter(n => !looksLikePhone(n)),
    },
    messages: written.map(m => ({ ...m, direction: direction(m.author), subject: null, externalId: null })),
    document: null,
  }
}
