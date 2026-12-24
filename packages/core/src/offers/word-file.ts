/**
 * Is this really a Word document (.docx)? Every Office file is a zip, so its first bytes say nothing: a
 * renamed .xlsx or a plain .zip starts the same way. The package names its main part in
 * `[Content_Types].xml`; only a Word document names this one (a macro document or a template does not).
 */
import { strFromU8, unzipSync } from 'fflate'

const CONTENT_TYPES = '[Content_Types].xml'
const WORD_MAIN = /["']application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml["']/
/** The list of parts is a few KB. Nothing larger is unpacked, whatever the archive claims. */
const CONTENT_TYPES_MAX_BYTES = 1024 * 1024

export function isWordFile(bytes: Uint8Array): boolean {
  try {
    const parts = unzipSync(bytes, { filter: file => file.name === CONTENT_TYPES && file.originalSize <= CONTENT_TYPES_MAX_BYTES })
    const list = parts[CONTENT_TYPES]
    return list != null && WORD_MAIN.test(strFromU8(list))
  } catch {
    return false // not a zip, or a broken one
  }
}
