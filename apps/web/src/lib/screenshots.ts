/**
 * The screenshots of a conversation as they arrive from the panel (FA-A.37): how many, how big, and
 * whether each really is a picture, decided from its content and not from its name or declared type.
 * They live in memory for the length of the request: nothing here writes or logs them. SERVER-ONLY.
 */
import sharp from 'sharp'
import type { Screenshot } from '@fa/core/ai/read-conversation'
import { parseIsoDateStrict, warsawToday } from '@fa/core/inquiries/dates'
import { SCREENSHOTS_MAX, SCREENSHOTS_MAX_BYTES } from '@fa/db/shared/conversation-screens'

const TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const
/** A small file can hold a huge picture: this is where unpacking stops. */
const MAX_PIXELS = 40_000_000

/** The pictures with the day each was taken, or null when the request is not a valid one. */
export async function screenshotsOf(form: FormData): Promise<Screenshot[] | null> {
  const files = form.getAll('screenshot')
  const days = form.getAll('takenOn')
  if (files.length === 0 || files.length > SCREENSHOTS_MAX || days.length !== files.length) return null
  const pictures = files.filter(f => f instanceof File)
  if (pictures.length !== files.length || pictures.reduce((sum, f) => sum + f.size, 0) > SCREENSHOTS_MAX_BYTES) return null

  const read = await Promise.all(pictures.map(async (file, i): Promise<Screenshot | null> => {
    const takenOn = days[i]
    if (typeof takenOn !== 'string' || !parseIsoDateStrict(takenOn) || takenOn > warsawToday()) return null
    const bytes = Buffer.from(await file.arrayBuffer())
    // stats() unpacks the whole picture: a broken file or a text with a picture's first bytes fails here.
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS })
    const format = await Promise.all([picture.metadata(), picture.stats()]).then(([meta]) => meta.format, () => undefined)
    return format === 'jpeg' || format === 'png' || format === 'webp' ? { type: TYPES[format], bytes, takenOn } : null
  }))
  return read.every(s => s != null) ? read : null
}
