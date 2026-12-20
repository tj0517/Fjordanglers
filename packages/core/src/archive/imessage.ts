/**
 * The file written by scripts/imessage/export.py on a Mac. It is already the common format; the schema
 * is checked here because it arrives as an upload like any other.
 */
import { z } from 'zod'
import { EMAIL_ADDRESS, looksLikePhone } from './text'
import { MEDIA_KINDS, type ParsedConversation } from './types'

const ExportSchema = z.object({
  format: z.literal('fjordanglers-imessage'),
  version: z.literal(1),
  conversations: z.array(z.object({
    id: z.string().min(1).max(500),
    title: z.string().max(500),
    isGroup: z.boolean(),
    participants: z.array(z.string().max(320)).max(500),
    messages: z.array(z.object({
      id: z.string().min(1).max(200),
      at: z.iso.datetime(),
      fromMe: z.boolean(),
      author: z.string().max(320),
      text: z.string(),
      media: z.array(z.enum(MEDIA_KINDS)),
    })),
  })),
})

/** Null = not a file of that script. */
export function parseIMessage(json: unknown): ParsedConversation[] | null {
  const parsed = ExportSchema.safeParse(json)
  if (!parsed.success) return null
  return parsed.data.conversations.filter(c => c.messages.length > 0).map(c => ({
    matchKey: c.id, title: c.title === '' ? c.id : c.title, isGroup: c.isGroup, participants: c.participants, document: null,
    hints: c.isGroup ? { phones: [], emails: [], instagram: [], names: [] } : {
      phones: c.participants.filter(looksLikePhone),
      emails: c.participants.filter(p => EMAIL_ADDRESS.test(p)).map(p => p.toLowerCase()),
      instagram: [], names: [],
    },
    messages: c.messages.map(m => ({
      author: m.fromMe ? 'FjordAnglers' : m.author, direction: m.fromMe ? 'outbound' : 'inbound',
      at: new Date(m.at), text: m.text, subject: null, media: m.media, externalId: `imessage:${m.id}`,
    })),
  }))
}
