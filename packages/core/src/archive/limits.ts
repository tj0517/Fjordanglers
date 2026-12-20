/** Limits of an upload, the same in the browser and on the server; the bucket enforces the first one, too. */
export const UPLOAD_MAX_BYTES = 50 * 1024 * 1024
/** Unpacked text of one file. A zip that grows past it is refused while it is being read. */
export const UNPACKED_MAX_BYTES = 400 * 1024 * 1024
export const MAX_ENTRIES = 50_000

/**
 * The parts of an export that hold conversations; everything else in it — media, and in a Meta export
 * the rest of the account — is left out, so it never leaves the person's computer.
 */
export function wantedEntry(path: string): boolean {
  const name = path.split('/').pop() ?? ''
  if (path.startsWith('__MACOSX/') || name.startsWith('.')) return false
  if (/^message_\d+\.json$/i.test(name) || /\.(eml|mbox)$/i.test(name)) return true
  return /\.(txt|json|md)$/i.test(name) && path.split('/').length <= 2
}

/** No path of ours is ever built from a name in a zip; a name that tries to climb out still refuses the file. */
export const unsafePath = (path: string): boolean =>
  path.includes('\0') || path.includes('\\') || path.startsWith('/') || /^[a-z]:/i.test(path) || path.split('/').includes('..')
