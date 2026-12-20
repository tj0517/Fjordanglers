/**
 * The browser's half of an upload: whatever the person chose becomes one small zip with the text of the
 * export. An export with media is gigabytes, more than the storage and the server take (FA-A.13).
 * Streams through the file; nothing is uploaded here.
 */
import { Unzip, UnzipInflate, Zip, ZipDeflate } from 'fflate'
import { MAX_ENTRIES, UNPACKED_MAX_BYTES, UPLOAD_MAX_BYTES, unsafePath, wantedEntry } from './limits'
import { MailStripper } from './strip-mail'
import { ArchiveFormatError } from './types'

const isMail = (path: string) => /\.(mbox|eml)$/i.test(path)

async function readAll(file: Blob, onChunk: (chunk: Uint8Array, last: boolean) => void, onProgress?: (share: number) => void) {
  const reader = file.stream().getReader()
  let read = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    read += value.length
    onChunk(value, false)
    onProgress?.(file.size === 0 ? 1 : read / file.size)
  }
  onChunk(new Uint8Array(0), true)
}

export async function packExport(file: File, onProgress?: (share: number) => void): Promise<Blob> {
  const head = new Uint8Array(await file.slice(0, 300).arrayBuffer())
  const isZip = head[0] === 0x50 && head[1] === 0x4b
  const isMbox = new TextDecoder('latin1').decode(head).startsWith('From ')
  if (!isZip && !isMbox && !/\.(txt|json|md|eml|mbox)$/i.test(file.name)) throw new ArchiveFormatError('unknown_format')

  const parts: Uint8Array<ArrayBuffer>[] = []
  let packed = 0
  let unpacked = 0
  let entries = 0
  // An error thrown inside a callback of fflate would be lost, so it is kept and thrown after each chunk.
  let failure: Error | null = null
  const fail = (error: Error) => { failure ??= error }
  const check = () => { if (failure != null) throw failure }

  const zip = new Zip((error, chunk) => {
    if (error != null) return fail(error)
    packed += chunk.length
    if (packed > UPLOAD_MAX_BYTES) return fail(new ArchiveFormatError('too_large'))
    parts.push(chunk.slice())
  })
  const addEntry = (path: string) => {
    if (++entries > MAX_ENTRIES) fail(new ArchiveFormatError('too_large'))
    const entry = new ZipDeflate(path, { level: 6 })
    zip.add(entry)
    const write = (bytes: Uint8Array, last: boolean) => {
      unpacked += bytes.length
      if (unpacked > UNPACKED_MAX_BYTES) return fail(new ArchiveFormatError('too_large'))
      entry.push(bytes, last)
    }
    if (!isMail(path)) return write
    const stripper = new MailStripper(bytes => write(bytes, false))
    return (bytes: Uint8Array, last: boolean) => {
      stripper.push(bytes, last)
      if (last) write(new Uint8Array(0), true)
    }
  }

  if (isZip) {
    const unzip = new Unzip((entry) => {
      if (entry.name.endsWith('/') || !wantedEntry(entry.name)) return
      if (unsafePath(entry.name)) return fail(new ArchiveFormatError('unsafe_zip'))
      const write = addEntry(entry.name)
      entry.ondata = (error, chunk, final) => (error != null ? fail(error) : write(chunk, final))
      entry.start()
    })
    unzip.register(UnzipInflate)
    await readAll(file, (chunk, last) => { unzip.push(chunk, last); check() }, onProgress)
  } else {
    // A mailbox is recognised by its content: Gmail and Apple Mail name the file differently.
    const name = file.name.replace(/[\\/]/g, '_')
    const write = addEntry(isMbox && !/\.mbox$/i.test(name) ? `${name}.mbox` : name)
    await readAll(file, (chunk, last) => { write(chunk, last); check() }, onProgress)
  }
  if (entries === 0) throw new ArchiveFormatError('unknown_format')
  zip.end()
  check()
  return new Blob(parts, { type: 'application/zip' })
}
