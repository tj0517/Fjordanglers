/**
 * The common format of the conversation archive (FA-A.13): every parser returns it, everything after
 * the parsers — matching, deduplication, saving — knows only it. No Node API here: the browser reads it too.
 */
export type ArchiveChannel = 'whatsapp' | 'instagram' | 'messenger' | 'email' | 'imessage' | 'profile'

/** The trace a file leaves in the conversation; the file itself is never kept. `media` = the export does not say what it was. */
export const MEDIA_KINDS = ['photo', 'video', 'voice', 'sticker', 'file', 'location', 'contact', 'media'] as const
export type MediaKind = (typeof MEDIA_KINDS)[number]

export interface ParsedMessage {
  author: string
  /** Null = the export does not say which side wrote it. */
  direction: 'inbound' | 'outbound' | null
  at: Date
  text: string
  subject: string | null
  media: MediaKind[]
  /** The channel's own id of the message, when it has one. */
  externalId: string | null
}

/** What the export says about the person on the other side, for matching. */
export interface PersonHints {
  phones: string[]
  emails: string[]
  instagram: string[]
  names: string[]
}

export interface ParsedConversation {
  /** Null = the channel gives none (WhatsApp); the conversation is then recognised by its messages. */
  matchKey: string | null
  title: string
  isGroup: boolean
  participants: string[]
  hints: PersonHints
  messages: ParsedMessage[]
  /** The text of a guide profile; such a conversation has no messages. */
  document: string | null
}

export interface ParsedExport {
  channel: ArchiveChannel
  conversations: ParsedConversation[]
  /** Things in the file that could not be read, in words for the report. */
  unreadable: string[]
}

/** Who "we" are in an export. */
export interface OwnIdentity {
  names: string[]
  emails: string[]
}

/** The file is refused as a whole and nothing is saved. */
export class ArchiveFormatError extends Error {
  constructor(readonly code: 'unknown_format' | 'which_platform' | 'too_large' | 'unsafe_zip' | 'empty') {
    super(code)
    this.name = 'ArchiveFormatError'
  }
}
