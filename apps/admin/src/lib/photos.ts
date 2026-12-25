/** Opens an uploaded file and makes the picture a page will show (FA-A.39). SERVER-ONLY. */
import sharp from 'sharp'

const MAX_SIDE = 2000
/** A small file can hold a huge picture: this is where unpacking stops. */
const MAX_PIXELS = 60_000_000
const FORMATS = ['jpeg', 'png', 'webp']

/** The file cannot be used; the message is for the person who added it. */
export class PhotoRefused extends Error {}

/** What the file is comes from its content, never from its name. Upright, at most 2000 px, without the camera's data. */
export async function makePhoto(source: Buffer): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const read = async () => sharp(source, { limitInputPixels: MAX_PIXELS })
  const format = await read().then(image => image.metadata()).then(meta => meta.format, () => undefined)
  if (format == null || !FORMATS.includes(format)) throw new PhotoRefused('This file is not a photo we can use. Save it as JPG, PNG or WebP and try again.')
  try {
    const { data, info } = await (await read()).rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#FDFAF7' }).jpeg({ quality: 84, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    return { jpeg: data, width: info.width, height: info.height }
  } catch {
    throw new PhotoRefused('This photo could not be opened. Save it again as JPG and try once more.')
  }
}
