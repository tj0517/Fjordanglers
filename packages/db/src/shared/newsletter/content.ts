/**
 * What a newsletter is made of (FA-7.22): the shape the panel edits and the server stores, what still
 * has to be put right before it can go out, and the links in it. Pure: shared by the panel and the site.
 *
 * Every text is plain text. The only markup is a link in a Text block, `[words](https://…)`; an
 * address that is not https never becomes a link.
 */
import { z } from 'zod'

export const SIGNATURES = ['krzychu', 'tymon', 'both'] as const
export type Signature = (typeof SIGNATURES)[number]
export const SIGNATURE_NAMES: Record<Signature, string> = { krzychu: 'Krzychu', tymon: 'Tymon', both: 'Tymon & Krzychu' }

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
/** An object of the bucket newsletter-images made ready by the site: never an address someone typed. */
const IMAGE_PATH = new RegExp(`^(mail|own|photo)/${UUID}\\.(jpg|png|gif)$`)

const imageSchema = z.strictObject({ path: z.string().regex(IMAGE_PATH), bytes: z.number().int().min(1).max(20_000_000) })
export type NewsletterImage = z.infer<typeof imageSchema>

const line = z.string().max(300)
const text = z.string().max(10_000)
const id = z.string().regex(/^[A-Za-z0-9-]{1,40}$/)
const pair = z.strictObject({ label: line, value: line })

const blockSchema = z.discriminatedUnion('kind', [
  z.strictObject({ id, kind: z.literal('text'), heading: line, text }),
  z.strictObject({ id, kind: z.literal('article'), image: imageSchema.nullable(), alt: line, title: line, description: z.string().max(1000), button: line, link: z.string().max(2000) }),
  z.strictObject({ id, kind: z.literal('picture'), image: imageSchema.nullable(), alt: line, caption: z.string().max(500), link: z.string().max(2000) }),
  z.strictObject({ id, kind: z.literal('dark'), eyebrow: line, title: line, text: z.string().max(1000) }),
  z.strictObject({ id, kind: z.literal('numbers'), items: z.array(pair).min(2).max(3) }),
  z.strictObject({ id, kind: z.literal('trip'), title: line, tiles: z.array(pair).length(2), button: line, link: z.string().max(2000) }),
  z.strictObject({ id, kind: z.literal('button'), text: line, link: z.string().max(2000) }),
])
export type NewsletterBlock = z.infer<typeof blockSchema>
export type BlockKind = NewsletterBlock['kind']

/** The three kinds of top graphic keep their own fields, so switching between them loses nothing. */
const heroSchema = z.strictObject({
  mode:    z.enum(['photo', 'own', 'none']),
  photo:   imageSchema.nullable(),
  eyebrow: z.string().max(60),
  title:   z.string().max(100),
  own:     imageSchema.nullable(),
  ownAlt:  line,
})
export type NewsletterHero = z.infer<typeof heroSchema>

export const newsletterContentSchema = z.strictObject({ hero: heroSchema, blocks: z.array(blockSchema).max(40) })
export type NewsletterContent = z.infer<typeof newsletterContentSchema>

const oneLine = (max: number) => z.string().max(max).regex(/^[^\r\n]*$/)
export const newsletterDraftSchema = z.strictObject({
  subject:   oneLine(200),
  inboxText: oneLine(300),
  signature: z.enum(SIGNATURES),
  content:   newsletterContentSchema,
})
export type NewsletterDraft = z.infer<typeof newsletterDraftSchema>

export const EMPTY_HERO: NewsletterHero = { mode: 'none', photo: null, eyebrow: '', title: '', own: null, ownAlt: '' }

/** A new, empty block of a kind. */
export function newBlock(kind: BlockKind, blockId: string): NewsletterBlock {
  const none = { label: '', value: '' }
  switch (kind) {
    case 'text':    return { id: blockId, kind, heading: '', text: '' }
    case 'article': return { id: blockId, kind, image: null, alt: '', title: '', description: '', button: 'Read the guide', link: '' }
    case 'picture': return { id: blockId, kind, image: null, alt: '', caption: '', link: '' }
    case 'dark':    return { id: blockId, kind, eyebrow: '', title: '', text: '' }
    case 'numbers': return { id: blockId, kind, items: [none, none] }
    case 'trip':    return { id: blockId, kind, title: '', tiles: [{ label: 'Season', value: '' }, { label: 'From', value: '' }], button: 'See the trip', link: '' }
    case 'button':  return { id: blockId, kind, text: '', link: '' }
  }
}

// ─── Links ────────────────────────────────────────────────────────────────────

/** The address when it may stand in a mail: https, a real host, no name or password in it. */
export function httpsUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && url.hostname.includes('.') && url.username === '' && url.password === '' ? url.toString() : null
  } catch {
    return null
  }
}

/** Marks a link to our own site, so visits from this newsletter can be counted. Other sites get their link unchanged. */
export function withUtm(link: string, campaign: string): string {
  const url = new URL(link)
  if (url.hostname !== 'fjordanglers.com' && !url.hostname.endsWith('.fjordanglers.com')) return link
  for (const [name, value] of [['utm_source', 'newsletter'], ['utm_medium', 'email'], ['utm_campaign', campaign]]) url.searchParams.set(name, value)
  return url.toString()
}

/** `2026-12-23-may-in-iceland`: the day the draft was made, in Poland, and its subject. */
export function campaignOf(createdAt: string, subject: string): string {
  const day = new Date(createdAt).toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
  const topic = subject.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-+|-+$/g, '')
  return topic === '' ? day : `${day}-${topic}`
}

export type TextPart = { text: string; link: string | null; refused?: true }
const LINK = /\[([^\]\n]+)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/g

/** The paragraphs of a Text block, each a row of plain parts and links. `refused`: an address that may not be one. */
export function paragraphsOf(value: string): TextPart[][] {
  return value.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map(p => p.trim()).filter(p => p !== '').map(paragraph => {
    const parts: TextPart[] = []
    let from = 0
    for (const match of paragraph.matchAll(LINK)) {
      if (match.index > from) parts.push({ text: paragraph.slice(from, match.index), link: null })
      const link = httpsUrl(match[2])
      parts.push(link != null ? { text: match[1], link } : { text: match[1], link: null, refused: true })
      from = match.index + match[0].length
    }
    if (from < paragraph.length) parts.push({ text: paragraph.slice(from), link: null })
    return parts
  })
}

// ─── What is missing ──────────────────────────────────────────────────────────

/** The letters of the title font (Fraunces and DM Sans as the site has them): no ł, ń, ś and the like. */
const NOT_IN_TITLE_FONT = /[^\u0020-\u007E\u00A0-\u00AC\u00AE-\u00FF\u0131\u0152\u0153\u2013\u2014\u2018-\u201A\u201C-\u201E\u2022\u2026\u2039\u203A\u20AC\u2122\u2212]/u

/** Field → what to correct. Keys: `subject`, `inboxText`, `hero.<field>`, `blocks`, `blocks.<id>.<field>`. */
export type NewsletterProblems = Record<string, string>

const LINK_MESSAGE = 'Paste the whole address, starting with https://'

/** Everything that stops this draft from going out. Empty: it can be tested. */
export function problemsOf(draft: NewsletterDraft): NewsletterProblems {
  const found: NewsletterProblems = {}
  const need = (key: string, value: string, message: string) => { if (value.trim() === '') found[key] ??= message }
  const link = (key: string, value: string, optional = false) => {
    if (optional && value.trim() === '') return
    if (httpsUrl(value) == null) found[key] = LINK_MESSAGE
  }
  // Resend fills {{{…}}} for each recipient: a stray one would become something nobody wrote.
  const plain = (key: string, value: string) => { if (/\{\{|\}\}/.test(value)) found[key] ??= 'Remove the double curly brackets.' }

  need('subject', draft.subject, 'Write a subject.')
  need('inboxText', draft.inboxText, 'Write the line shown next to the subject.')
  plain('subject', draft.subject)
  plain('inboxText', draft.inboxText)

  const { hero, blocks } = draft.content
  if (hero.mode === 'photo') {
    if (hero.photo == null) found['hero.photo'] = 'Add a photo.'
    need('hero.title', hero.title, 'Write the title on the photo.')
    for (const field of ['eyebrow', 'title'] as const) {
      const letter = NOT_IN_TITLE_FONT.exec(hero[field])?.[0]
      if (letter != null) found[`hero.${field}`] = `The title font has no “${letter}”. Use another word.`
      plain(`hero.${field}`, hero[field])
    }
  }
  if (hero.mode === 'own') {
    if (hero.own == null) found['hero.own'] = 'Upload the graphic.'
    need('hero.ownAlt', hero.ownAlt, 'Write what is in the graphic: some mailboxes show this instead of it.')
    plain('hero.ownAlt', hero.ownAlt)
  }

  if (blocks.length === 0) found.blocks = 'Add at least one block.'
  if (new Set(blocks.map(b => b.id)).size !== blocks.length) found.blocks = 'Two blocks have the same id. Remove one and add it again.'
  for (const block of blocks) {
    const at = (field: string) => `blocks.${block.id}.${field}`
    for (const [field, value] of Object.entries(block)) if (typeof value === 'string') plain(at(field), value)
    switch (block.kind) {
      case 'text':
        need(at('text'), block.text, 'Write the text, or remove the block.')
        if (paragraphsOf(block.text).flat().some(part => part.refused)) found[at('text')] = `A link in this text does not work. ${LINK_MESSAGE}`
        break
      case 'article':
        if (block.image == null) found[at('image')] = 'Add a photo.'
        need(at('title'), block.title, 'Write a title.')
        need(at('button'), block.button, 'Write what the button says.')
        link(at('link'), block.link)
        break
      case 'picture':
        if (block.image == null) found[at('image')] = 'Add a picture.'
        need(at('alt'), block.alt, 'Write what is in the picture.')
        link(at('link'), block.link, true)
        break
      case 'dark':
        need(at('title'), block.title, 'Write the big title.')
        break
      case 'numbers':
      case 'trip': {
        const list = block.kind === 'numbers' ? block.items : block.tiles
        list.forEach((item, i) => {
          need(at(`${i}.value`), item.value, 'Fill this in.')
          need(at(`${i}.label`), item.label, 'Fill this in.')
          plain(at(`${i}.value`), item.value)
          plain(at(`${i}.label`), item.label)
        })
        if (block.kind === 'trip') {
          need(at('title'), block.title, 'Write a title.')
          need(at('button'), block.button, 'Write what the button says.')
          link(at('link'), block.link)
        }
        break
      }
      case 'button':
        need(at('text'), block.text, 'Write what the button says.')
        link(at('link'), block.link)
    }
  }
  return found
}
