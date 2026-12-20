/**
 * From the uploaded zip to the common format. Server side: the zip comes from a browser, so every limit
 * is checked again here, on the bytes that really come out and not on what the zip says about itself.
 */
import { Unzip, UnzipInflate } from 'fflate'
import { parseIMessage } from './imessage'
import { MAX_ENTRIES, UNPACKED_MAX_BYTES, unsafePath, wantedEntry } from './limits'
import { isMbox, parseMail, splitMbox } from './mail'
import { metaPlatform, parseMeta, readMetaThread } from './meta'
import { parseProfile } from './profile'
import { ArchiveFormatError, type OwnIdentity, type ParsedConversation, type ParsedExport } from './types'
import { isWhatsAppText, parseWhatsApp } from './whatsapp'

const CHUNK = 1 << 20

export function unpack(zip: Uint8Array, maxBytes = UNPACKED_MAX_BYTES): Map<string, Uint8Array> {
  if (zip[0] !== 0x50 || zip[1] !== 0x4b) throw new ArchiveFormatError('unknown_format')
  const files = new Map<string, Uint8Array>()
  let failure: Error | null = null
  let total = 0
  let entries = 0
  const unzip = new Unzip((entry) => {
    if (++entries > MAX_ENTRIES) { failure ??= new ArchiveFormatError('too_large'); return }
    if (unsafePath(entry.name)) { failure ??= new ArchiveFormatError('unsafe_zip'); return }
    if (entry.name.endsWith('/') || !wantedEntry(entry.name)) return
    const chunks: Uint8Array[] = []
    entry.ondata = (error, chunk, final) => {
      if (error != null) { failure ??= new ArchiveFormatError('unknown_format'); return }
      total += chunk.length
      if (total > maxBytes) { failure ??= new ArchiveFormatError('too_large'); entry.terminate(); return }
      chunks.push(chunk)
      if (final) files.set(entry.name, Buffer.concat(chunks))
    }
    entry.start()
  })
  unzip.register(UnzipInflate)
  for (let at = 0; at < zip.length; at += CHUNK) {
    try {
      unzip.push(zip.subarray(at, at + CHUNK), at + CHUNK >= zip.length)
    } catch {
      failure ??= new ArchiveFormatError('unknown_format')
    }
    if (failure != null) throw failure
  }
  return files
}

function textOf(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  return new TextDecoder('utf-8').decode(bytes)
}

function jsonOf(text: string): unknown {
  try { return JSON.parse(text) } catch { return undefined }
}

/** Throws ArchiveFormatError when the file as a whole is not an export we know. */
export async function readExport(fileName: string, zip: Uint8Array, own: OwnIdentity): Promise<ParsedExport> {
  const files = [...unpack(zip)]
  const unreadable: string[] = []
  const ending = (pattern: RegExp) => files.filter(([path]) => pattern.test(path))

  // E-mail
  const mails = ending(/\.(eml|mbox)$/i)
  if (mails.length > 0) {
    const sources = function* () {
      for (const [path, bytes] of mails) {
        if (/\.mbox$/i.test(path) || isMbox(bytes)) yield* splitMbox(bytes)
        else yield bytes
      }
    }
    const { conversations, unreadable: n } = await parseMail(sources(), own)
    if (conversations.length === 0) throw new ArchiveFormatError(n > 0 ? 'unknown_format' : 'empty')
    if (n > 0) unreadable.push(`${n} ${n === 1 ? 'e-mail' : 'e-mails'} without a date or a sender`)
    return { channel: 'email', conversations, unreadable }
  }

  // Instagram, Messenger, iMessage
  const jsons = ending(/\.json$/i).map(([path, bytes]) => ({ path, raw: textOf(bytes) }))
  if (jsons.length > 0) {
    const read = jsons.map(({ path, raw }) => ({ path, raw, json: jsonOf(raw) }))
    const fromMac = read.map(({ json }) => parseIMessage(json)).filter(c => c != null)
    if (fromMac.length > 0) return known({ channel: 'imessage', conversations: fromMac.flat(), unreadable })

    const threads = read.map(({ path, json }) => ({ path, thread: readMetaThread(json) }))
    const good = threads.flatMap(({ path, thread }) => (thread == null ? [] : [{ path, thread }]))
    if (good.length === 0) throw new ArchiveFormatError('unknown_format')
    const channel = metaPlatform([...jsons.map(j => j.path), fileName], jsons.map(j => j.raw))
    if (channel == null) throw new ArchiveFormatError('which_platform')
    for (const { path, thread } of threads) {
      if (thread == null && /message_\d+\.json$/i.test(path)) unreadable.push(path.split('/').slice(-2, -1)[0] ?? path)
    }
    return known({ channel, conversations: parseMeta(channel, good), unreadable })
  }

  // A guide profile
  const profiles = ending(/\.md$/i).map(([path, bytes]) => ({ path, text: textOf(bytes) })).filter(p => p.text.trim() !== '')
  if (profiles.length > 0) return { channel: 'profile', conversations: profiles.map(p => parseProfile(p.text, p.path)), unreadable }

  // WhatsApp: one text file per conversation
  const chats = ending(/\.txt$/i).map(([path, bytes]) => ({ path, text: textOf(bytes) })).filter(c => isWhatsAppText(c.text))
  if (chats.length === 0) throw new ArchiveFormatError('unknown_format')
  const conversations: ParsedConversation[] = []
  for (const { path, text } of chats) {
    // With several chats in one zip the zip's own name says nothing about any of them.
    const names = chats.length === 1 ? [path, fileName] : [path]
    try {
      conversations.push(parseWhatsApp(text, names, own))
    } catch (error) {
      if (!(error instanceof ArchiveFormatError) || chats.length === 1) throw error
      unreadable.push(path)
    }
  }
  return known({ channel: 'whatsapp', conversations, unreadable })
}

function known(read: ParsedExport): ParsedExport {
  if (read.conversations.length === 0) throw new ArchiveFormatError('empty')
  return read
}
