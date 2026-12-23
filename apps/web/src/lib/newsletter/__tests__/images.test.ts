/** Pictures of a newsletter (FA-7.22): what a mail can carry, made from what people upload. Local
 * storage; on CI, whose stack has none, the files stay in memory and the rest is the real thing. */
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { afterAll, expect, it, vi } from 'vitest'
import { imageExists, readImage, removeUpload, storeImage } from '@fa/db/newsletter-images'
import type { ImageUse } from '@fa/db/shared/newsletter/images'
import { EMPTY_HERO } from '@fa/db/shared/newsletter/content'

vi.mock('@fa/db/newsletter-images', async original => {
  const [real, { storageUp }] = [await original<typeof import('@fa/db/newsletter-images')>(), await import('@fa/db/testing/archive-storage')]
  if (storageUp) return real
  const files = new Map<string, Buffer>()
  return {
    ...real,
    storeImage: async (path: string, bytes: Buffer) => { files.set(path, bytes) },
    readImage: async (path: string) => files.get(path) ?? null,
    imageExists: async (path: string) => files.has(path),
    removeUpload: async (path: string) => { files.delete(path) },
  }
})

import { graphicOf } from '../graphic'
import { ImageRefused, keepUpload } from '../images'

const made: string[] = []
afterAll(async () => { for (const path of made) await removeUpload(path) })

const canvas = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#3a6ea5' } })
const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' }
async function keep(bytes: Buffer, ext: string, use: ImageUse) {
  const path = `upload/${randomUUID()}.${ext}`
  await storeImage(path, bytes, TYPES[ext])
  try {
    const image = await keepUpload(path, use)
    made.push(image.path)
    const stored = (await readImage(image.path))!
    return { image, stored, meta: await sharp(stored).metadata() }
  } finally { expect(await imageExists(path)).toBe(false) }
}

it('WebP becomes JPG and a wide picture 1200 px; a small one is not made larger', async () => {
  const wide = await keep(await canvas(3000, 1500).webp().toBuffer(), 'webp', 'mail')
  expect(wide.image.path).toMatch(/^mail\/.*\.jpg$/)
  expect(wide.meta).toMatchObject({ format: 'jpeg', width: 1200, height: 600 })
  expect(wide.image.bytes).toBe(wide.stored.length)
  expect((await keep(await canvas(500, 300).png().toBuffer(), 'png', 'mail')).meta).toMatchObject({ format: 'png', width: 500 })
})

it('a GIF, and the own top graphic whatever it is, are stored byte for byte', async () => {
  const gif = await canvas(1600, 200).gif().toBuffer()
  expect((await keep(gif, 'gif', 'mail')).stored.equals(gif)).toBe(true)
  const own = await canvas(2400, 900).jpeg().toBuffer()
  expect((await keep(own, 'jpg', 'own')).stored.equals(own)).toBe(true)
})

it('RED: a file that only pretends to be a picture, an SVG, and WebP as a top graphic are refused', async () => {
  await expect(keep(Buffer.from('<script>alert(1)</script>'), 'jpg', 'mail')).rejects.toThrow(ImageRefused)
  await expect(keep(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 'png', 'own')).rejects.toThrow(ImageRefused)
  await expect(keep(await canvas(20, 20).webp().toBuffer(), 'jpg', 'own')).rejects.toThrow(ImageRefused)
})

it('"Photo + title" is a 1200×1200 JPG, made once for the same photo and words', async () => {
  const { image } = await keep(await canvas(1600, 1000).jpeg().toBuffer(), 'jpg', 'photo')
  const hero = { ...EMPTY_HERO, mode: 'photo' as const, photo: image, eyebrow: 'Iceland', title: 'Big browns' }
  const [first, again, other] = [await graphicOf(hero), await graphicOf(hero), await graphicOf({ ...hero, title: 'Big trout' })]
  made.push(first!.path, other!.path)
  expect(again).toEqual(first)
  expect(other!.path).not.toBe(first!.path)
  expect(await sharp((await readImage(first!.path))!).metadata()).toMatchObject({ format: 'jpeg', width: 1200, height: 1200 })
  expect(first!.alt).toBe('Iceland: Big browns')
}, 30_000)
