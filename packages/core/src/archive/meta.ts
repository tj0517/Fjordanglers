/**
 * Instagram and Messenger, "Download your information" as JSON: one folder per thread with
 * `message_1.json`, `message_2.json`… Meta writes non-ASCII text as UTF-8 bytes posing as Latin-1
 * ("cześć" arrives as "cze\u00c5\u009b\u00c4\u0087"); `decoded` puts it back.
 */
import { z } from 'zod'
import type { MediaKind, ParsedConversation, ParsedMessage } from './types'

const list = z.array(z.unknown()).optional()
const MessageSchema = z.object({
  sender_name: z.string().optional(),
  timestamp_ms: z.number().int().positive(),
  content: z.string().optional(),
  photos: list, videos: list, audio_files: list, files: list, gifs: list,
  sticker: z.unknown().optional(),
  share: z.object({ link: z.string().optional(), share_text: z.string().optional() }).optional(),
})
const ThreadSchema = z.object({
  participants: z.array(z.object({ name: z.string() })),
  messages: z.array(MessageSchema),
  title: z.string().optional(),
  thread_path: z.string().optional(),
  joinable_mode: z.unknown().optional(),
})
type Thread = z.infer<typeof ThreadSchema>

export function decoded(s: string): string {
  if (!/[\u0080-\u00ff]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s
  const text = Buffer.from(s, 'latin1').toString('utf8')
  return text.includes('\ufffd') ? s : text
}

/** Null = this JSON is not a thread of a Meta export. */
export function readMetaThread(json: unknown): Thread | null {
  const parsed = ThreadSchema.safeParse(json)
  return parsed.success ? parsed.data : null
}

/** Instagram or Messenger? The folders of the export say so, or the file's name. */
export function metaPlatform(paths: string[], rawJson: string[]): 'instagram' | 'messenger' | null {
  const says = (s: string): 'instagram' | 'messenger' | null =>
    /instagram/i.test(s) ? 'instagram' : /facebook|messenger/i.test(s) ? 'messenger' : null
  for (const path of paths) {
    const platform = says(path)
    if (platform != null) return platform
  }
  for (const raw of rawJson) {
    // Only where the export keeps its files; a link somebody sent says nothing.
    const uri = /"uri"\s*:\s*"[^"]*your_(instagram|facebook)_activity/.exec(raw)
    if (uri != null) return uri[1] === 'instagram' ? 'instagram' : 'messenger'
  }
  return null
}

function toMessage(m: Thread['messages'][number], ownName: string | null): ParsedMessage | null {
  const media: MediaKind[] = []
  const add = (items: unknown[] | undefined, kind: MediaKind) => { for (let i = 0; i < (items?.length ?? 0); i++) media.push(kind) }
  add(m.photos, 'photo'); add(m.gifs, 'photo'); add(m.videos, 'video'); add(m.audio_files, 'voice'); add(m.files, 'file')
  if (m.sticker != null) media.push('sticker')
  const text = [m.content, m.share?.share_text, m.share?.link]
    .filter((t): t is string => t != null && t.trim() !== '').map(decoded)
    .filter((t, i, all) => all.findIndex(o => o.includes(t)) === i)
    .join('\n').trim()
  if (text === '' && media.length === 0) return null
  const author = decoded(m.sender_name ?? '')
  return {
    author, at: new Date(m.timestamp_ms), text, media, subject: null, externalId: null,
    direction: ownName == null ? null : author === ownName ? 'outbound' : 'inbound',
  }
}

/** `files`: every thread file of the export; the parts of one thread are put together. */
export function parseMeta(channel: 'instagram' | 'messenger', files: { path: string; thread: Thread }[]): ParsedConversation[] {
  const threads = new Map<string, Thread[]>()
  for (const { path, thread } of files) {
    const folder = (thread.thread_path ?? path.replace(/\/?message_\d+\.json$/i, '')).split('/').filter(Boolean).pop()
    // Moving a thread to the archive changes its folder's parent, not its name.
    const key = folder == null || /\.json$/i.test(folder) ? `title:${decoded(thread.title ?? '')}` : decoded(folder)
    threads.set(key, [...(threads.get(key) ?? []), thread])
  }

  // The owner of the export is the one who takes part in every conversation.
  const counts = new Map<string, number>()
  for (const parts of threads.values()) {
    for (const name of new Set(parts[0].participants.map(p => decoded(p.name)))) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const everywhere = threads.size < 2 ? [] : [...counts].filter(([, n]) => n === threads.size).map(([name]) => name)

  return [...threads].flatMap(([key, parts]) => {
    const names = [...new Set(parts[0].participants.map(p => decoded(p.name)))]
    const title = decoded(parts[0].title ?? '').trim()
    const isGroup = names.length > 2 || parts.some(p => p.joinable_mode != null)
    const owner = everywhere.length === 1 ? everywhere[0]
      : !isGroup && names.length === 2 && names.includes(title) ? names.find(n => n !== title) ?? null
        : null
    const others = names.filter(n => n !== owner)
    const shown = title !== '' ? title : others.join(', ')
    const messages = parts.flatMap(p => p.messages)
      .map(m => toMessage(m, owner)).filter(m => m != null)
      .sort((a, b) => a.at.getTime() - b.at.getTime())
    if (messages.length === 0) return []

    const known = !isGroup && (owner != null || others.length === 1)
    return [{
      matchKey: key, title: shown === '' ? key : shown, isGroup, participants: others, messages, document: null,
      hints: {
        phones: [], emails: [], names: known ? [...new Set([shown, ...others])] : [],
        // The folder is `<account or name>_<number>`; an account without a display name is listed by its handle.
        instagram: channel === 'instagram' && known
          ? [...new Set([key.replace(/_\d+$/, ''), ...others].filter(h => /^[a-z0-9._]{2,30}$/i.test(h)))] : [],
      },
    }]
  })
}
