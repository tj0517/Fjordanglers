/**
 * Makes an uploaded or a blog picture ready for a mail (FA-7.22). SERVER-ONLY.
 *
 * The own top graphic goes out byte for byte. Any other picture is at most 1200 px wide and never
 * WebP, which Outlook does not draw; a GIF is left alone, or it would stop moving.
 */
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { env } from '@fa/db/env'
import { readBlogPost } from '@fa/db/queries'
import { readImage, removeUpload, storeImage } from '@fa/db/newsletter-images'
import type { ImageUse } from '@fa/db/shared/newsletter/images'

const MAIL_WIDTH = 1200
/** Kept larger under a title: the graphic crops into it. */
const PHOTO_WIDTH = 2400
const MAX_SOURCE_BYTES = 15 * 1024 * 1024
/** A small file can hold a huge picture: this is where unpacking stops. */
const MAX_PIXELS = 60_000_000

export type StoredImage = { path: string; bytes: number }
/** The picture cannot be used; the message is for the person who added it. */
export class ImageRefused extends Error {}

const FORMATS: Record<string, { ext: 'jpg' | 'png' | 'gif'; type: string }> = {
  jpeg: { ext: 'jpg', type: 'image/jpeg' }, png: { ext: 'png', type: 'image/png' }, gif: { ext: 'gif', type: 'image/gif' },
}

async function prepare(source: Buffer, use: ImageUse): Promise<{ bytes: Buffer; ext: 'jpg' | 'png' | 'gif'; type: string }> {
  const read = () => sharp(source, { limitInputPixels: MAX_PIXELS })
  const format = await read().metadata().then(meta => meta.format, () => undefined)
  if (format == null || (format !== 'webp' && FORMATS[format] == null)) throw new ImageRefused('This file is not a picture we can use. Save it as JPG or PNG and try again.')
  if (use === 'own') {
    if (format === 'webp') throw new ImageRefused('A top graphic has to be JPG, PNG or GIF.')
    return { bytes: source, ...FORMATS[format] }
  }
  if (format === 'gif' && use === 'mail') return { bytes: source, ...FORMATS.gif }
  const sized = read().rotate().resize({ width: use === 'photo' ? PHOTO_WIDTH : MAIL_WIDTH, withoutEnlargement: true })
  try {
    return format === 'png' && use === 'mail'
      ? { bytes: await sized.png({ compressionLevel: 9 }).toBuffer(), ...FORMATS.png }
      : { bytes: await sized.flatten({ background: '#FDFAF7' }).jpeg({ quality: 84, mozjpeg: true }).toBuffer(), ...FORMATS.jpeg }
  } catch {
    throw new ImageRefused('This picture could not be opened. Save it again as JPG and try once more.')
  }
}

async function keep(source: Buffer, use: ImageUse): Promise<StoredImage> {
  const { bytes, ext, type } = await prepare(source, use)
  const path = `${use}/${randomUUID()}.${ext}`
  await storeImage(path, bytes, type)
  return { path, bytes: bytes.length }
}

/** An uploaded file becomes a picture of the newsletter; the upload itself is removed either way. */
export async function keepUpload(path: string, use: ImageUse): Promise<StoredImage> {
  const source = await readImage(path)
  if (source == null) throw new ImageRefused('The file did not arrive. Try again.')
  try {
    return await keep(source, use)
  } finally {
    await removeUpload(path)
  }
}

/** A copy of a blog post's photo, for the graphic and for the article block. Only our own storage and site are read. */
export async function keepPostPhoto(slug: string, siteOrigin: string): Promise<{ photo: StoredImage; picture: StoredImage }> {
  const post = await readBlogPost(slug)
  if (post == null) throw new ImageRefused('This post is not published.')
  const url = new URL(post.imageUrl, siteOrigin)
  if (url.origin !== siteOrigin && url.origin !== new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin) throw new ImageRefused('The photo of this post is on another website. Upload one instead.')
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (response?.ok !== true) throw new ImageRefused('The photo of this post could not be read. Upload one instead.')
  const source = Buffer.from(await response.arrayBuffer())
  if (source.length > MAX_SOURCE_BYTES) throw new ImageRefused('The photo of this post is too large. Upload a smaller one.')
  const [photo, picture] = await Promise.all([keep(source, 'photo'), keep(source, 'mail')])
  return { photo, picture }
}
