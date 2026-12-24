/** Made-up files for the tests of uploads (FA-A.35): the smallest ones that are what they say. */
import { strToU8, zipSync } from 'fflate'

const MAIN: Record<'docx' | 'xlsx' | 'docm', string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
  docm: 'application/vnd.ms-word.document.macroEnabled.main+xml',
}

export function officeFile(kind: keyof typeof MAIN, text = 'Made-up offer'): Uint8Array {
  const part = kind === 'xlsx' ? 'xl/workbook.xml' : 'word/document.xml'
  return zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/${part}" ContentType="${MAIN[kind]}"/></Types>`),
    [part]: strToU8(`<?xml version="1.0"?><text>${text}</text>`),
  })
}

export const plainZip = (): Uint8Array => zipSync({ 'readme.txt': strToU8('just a zip') })

export const pdfFile = (text = 'Made-up offer'): Uint8Array =>
  strToU8(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${text}\ntrailer\n<< >>\n%%EOF\n`)
