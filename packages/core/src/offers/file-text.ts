/**
 * The text of a client's offer file (FA-A.36), to check the model's quotes against, and to send for a Word
 * file. SERVER-ONLY: it runs on the site. The file comes from outside: how much is unpacked, how many
 * pages and how much text are limited here whatever the file claims, and a broken or locked one throws
 * OfferFileError. The error never holds text of the file.
 */
import { Unzip, UnzipInflate, strFromU8 } from 'fflate'
import { getDocumentProxy } from 'unpdf'
import type { FilePage } from './find-quote'

const MAX_PAGES = 100
const MAX_TEXT = 1_000_000
const CONTENT_TYPES = '[Content_Types].xml'
const CONTENT_TYPES_MAX_BYTES = 1024 * 1024
const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024
/** Fewer letters and digits than this in the whole file: its pages are pictures. */
const MIN_READABLE = 20

export class OfferFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OfferFileError'
  }
}

export const hasReadableText = (pages: readonly FilePage[]) =>
  pages.reduce((sum, p) => sum + (p.text.match(/[\p{L}\p{N}]/gu)?.length ?? 0), 0) >= MIN_READABLE

export async function offerFileText(bytes: Uint8Array, ext: 'pdf' | 'docx'): Promise<FilePage[]> {
  return ext === 'pdf' ? pdfPages(bytes) : [{ page: null, text: wordText(bytes) }]
}

/** What PDF.js gives for a piece of text; a marked-content item has neither. */
interface TextItem { str?: string; hasEOL?: boolean }

async function pdfPages(bytes: Uint8Array): Promise<FilePage[]> {
  // A copy: PDF.js takes the buffer over, and the same bytes still go to the model.
  const pdf = await getDocumentProxy(bytes.slice(), { verbosity: 0 }).catch((error: unknown) => {
    throw new OfferFileError(`the PDF cannot be opened (${error instanceof Error ? error.name : 'unknown'})`)
  })
  try {
    if (pdf.numPages > MAX_PAGES) throw new OfferFileError(`more than ${MAX_PAGES} pages`)
    const pages: FilePage[] = []
    let length = 0
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      // As a stream, so that a page which never ends is given up on the way.
      const reader = (page.streamTextContent() as ReadableStream<{ items: TextItem[] }>).getReader()
      let text = ''
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        const more = part.value.items.map(item => `${item.str ?? ''}${item.hasEOL === true ? '\n' : ''}`).join('')
        length += more.length
        if (length > MAX_TEXT) throw new OfferFileError('too much text')
        text += more
      }
      page.cleanup()
      pages.push({ page: number, text })
    }
    return pages
  } catch (error) {
    if (error instanceof OfferFileError) throw error
    throw new OfferFileError(`the PDF cannot be read (${error instanceof Error ? error.name : 'unknown'})`)
  } finally {
    await pdf.loadingTask.destroy()
  }
}

/** One part of the archive, unpacked piece by piece and given up at `maxBytes` of real output. */
function unpackPart(bytes: Uint8Array, name: string, maxBytes: number): string {
  const pieces: Uint8Array[] = []
  let size = 0
  const part = { found: false, done: false }
  const unzip = new Unzip(file => {
    if (file.name !== name || part.found) return
    part.found = true
    file.ondata = (error, piece, final) => {
      if (error != null) throw new OfferFileError('a broken archive')
      size += piece.length
      if (size > maxBytes) throw new OfferFileError('a part of the archive is too large')
      pieces.push(piece)
      if (final) part.done = true
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  try {
    // Small steps: one step can unpack to a thousand times its size before the limit above is asked.
    const STEP = 16 * 1024
    for (let at = 0; at < bytes.length && !part.done; at += STEP) unzip.push(bytes.subarray(at, at + STEP), at + STEP >= bytes.length)
  } catch (error) {
    if (error instanceof OfferFileError) throw error
    throw new OfferFileError('a broken archive')
  }
  if (!part.done) throw new OfferFileError(`the archive has no readable ${name === CONTENT_TYPES ? 'list of parts' : 'document'}`)
  const whole = new Uint8Array(size)
  let at = 0
  for (const piece of pieces) { whole.set(piece, at); at += piece.length }
  return strFromU8(whole)
}

const WORD_MAIN = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'

/** The package names its main part, usually word/document.xml. */
function mainPart(bytes: Uint8Array): string {
  const list = unpackPart(bytes, CONTENT_TYPES, CONTENT_TYPES_MAX_BYTES)
  const entry = list.match(/<[^<>]*Override[^<>]*>/g)?.find(tag => tag.includes(WORD_MAIN))
  const name = entry == null ? undefined : /PartName\s*=\s*["']\/?([^"']+)["']/.exec(entry)?.[1]
  if (name == null) throw new OfferFileError('not a Word document')
  return name
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text: string) => text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (whole, hex?: string, dec?: string, name?: string) => {
  if (name != null) return ENTITIES[name] ?? whole
  const code = hex != null ? parseInt(hex, 16) : Number(dec)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
})

/** What stands for a space or a line in the text, by the name of the closing or empty tag. */
const LAYOUT: Record<string, string> = { p: '\n', br: '\n', cr: '\n', tab: '\t', tc: '\t', noBreakHyphen: '-' }
/** Deleted text kept by "track changes", and the second copy of a text box for old versions of Word. */
const LEFT_OUT = new Set(['del', 'moveFrom', 'Fallback'])

function wordText(bytes: Uint8Array): string {
  const xml = unpackPart(bytes, mainPart(bytes), DOCUMENT_MAX_BYTES)
  let text = ''
  let hidden = 0
  let inText = false
  for (const [, tag, content] of xml.matchAll(/<([^<>]*)>|([^<]+)/g)) {
    if (tag == null) {
      if (inText && hidden === 0) text += decode(content)
      if (text.length > MAX_TEXT) throw new OfferFileError('too much text')
      continue
    }
    const [, closing, name, empty] = /^(\/?)(?:[\w.-]+:)?([\w.-]+)[^]*?(\/?)$/.exec(tag) ?? []
    if (name == null) continue
    if (LEFT_OUT.has(name) && empty === '') hidden += closing === '/' ? -1 : 1
    if (name === 't') inText = closing === '' && empty === ''
    if ((closing === '/' || empty === '/') && hidden === 0) text += LAYOUT[name] ?? ''
  }
  return text
}
