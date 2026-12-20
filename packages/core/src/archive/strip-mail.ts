/**
 * Takes the attachments out of a mailbox while it streams by, so that gigabytes of them are neither
 * uploaded nor kept. The headers of each attachment stay: the conversation still shows there was one.
 */
const NEWLINE = 10
const latin1 = new TextDecoder('latin1')

export class MailStripper {
  private rest: Uint8Array = new Uint8Array(0)
  private inHeader = true
  private header = ''
  private boundaries = new Set<string>()
  private skipping = false
  private afterEmpty = true

  constructor(private readonly emit: (bytes: Uint8Array) => void) {}

  push(chunk: Uint8Array, last: boolean): void {
    let data = chunk
    if (this.rest.length > 0) {
      data = new Uint8Array(this.rest.length + chunk.length)
      data.set(this.rest)
      data.set(chunk, this.rest.length)
    }
    const kept: Uint8Array[] = []
    let at = 0
    for (let end = data.indexOf(NEWLINE, at); end !== -1; end = data.indexOf(NEWLINE, at)) {
      const line = data.subarray(at, end + 1)
      if (this.keeps(line)) kept.push(line)
      at = end + 1
    }
    this.rest = data.slice(at)
    if (last && this.rest.length > 0) {
      if (this.keeps(this.rest)) kept.push(this.rest)
      this.rest = new Uint8Array(0)
    }
    if (kept.length === 0) return
    const out = new Uint8Array(kept.reduce((n, l) => n + l.length, 0))
    let to = 0
    for (const line of kept) { out.set(line, to); to += line.length }
    this.emit(out)
  }

  private keeps(line: Uint8Array): boolean {
    const empty = line[0] === NEWLINE || (line[0] === 13 && line[1] === NEWLINE)
    // "From " after an empty line: the next message of an .mbox.
    if (this.afterEmpty && line[0] === 70 && line[1] === 114 && /^From \S+.*\d{4}/.test(latin1.decode(line.subarray(0, 300)))) {
      this.boundaries.clear()
      this.startHeader()
      this.afterEmpty = false
      return true
    }
    this.afterEmpty = empty

    if (this.inHeader) {
      if (empty) this.endHeader()
      else if (this.header.length < 20_000) this.header += latin1.decode(line)
      return true
    }
    if (line[0] === 45 && line[1] === 45 && this.boundaries.size > 0) {
      const mark = latin1.decode(line).trimEnd().slice(2)
      if (this.boundaries.has(mark)) { this.startHeader(); return true }
      if (mark.endsWith('--') && this.boundaries.has(mark.slice(0, -2))) { this.skipping = false; return true }
    }
    return !this.skipping
  }

  private startHeader() { this.inHeader = true; this.header = ''; this.skipping = false }

  private endHeader() {
    const header = this.header.replace(/\r?\n[ \t]+/g, ' ')
    const type = /^content-type:\s*([^;\s]+)/im.exec(header)?.[1].toLowerCase() ?? 'text/plain'
    const boundary = /^content-type:.*\bboundary=(?:"([^"]+)"|([^;\s]+))/im.exec(header)
    if (boundary != null) this.boundaries.add(boundary[1] ?? boundary[2])
    const attached = /^content-disposition:\s*attachment/im.test(header)
    this.skipping = !type.startsWith('multipart/') && (attached || (!/^text\/(plain|html)$/.test(type) && !type.startsWith('message/')))
    this.inHeader = false
  }
}
