/**
 * The top graphic "Photo + title" (FA-7.22): the photo in FA navy with grain, fading under the logo and
 * the title. 1200×1200 JPG. The look was approved by tj on 2026-12-23 (title in the site's Fraunces).
 *
 * SERVER-ONLY. The same photo and words always give the same picture under the same name, so it is
 * made once and a mail that was tested is the mail that goes out.
 */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createElement, type CSSProperties, type ReactElement } from 'react'
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { imageExists, readImage, storeImage } from '@fa/db/newsletter-images'
import type { NewsletterHero } from '@fa/db/shared/newsletter/content'

/** Part of the name of every picture: change it when the look changes, and new ones are made. */
const LOOK = 1
const SIZE = 1200
const PAD = 80
type RGB = readonly [number, number, number]
const DARK: RGB = [7, 22, 36], MID: RGB = [30, 72, 114], LIGHT: RGB = [186, 208, 228], NIGHT: RGB = [7, 22, 38]

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v))
const smooth = (from: number, to: number, x: number) => { const t = clamp((x - from) / (to - from)); return t * t * (3 - 2 * t) }

/** The same grain every time. */
function grain() {
  let s = 7
  const next = () => {
    s = (s + 0x6D2B79F5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return () => (next() + next() + next() - 1.5) * 22
}

async function background(photo: Buffer): Promise<Buffer> {
  const { width, height } = await sharp(photo).rotate().toBuffer({ resolveWithObject: true }).then(r => r.info)
  const tall = height / width > 0.95
  const photoHeight = tall ? SIZE : 1000
  const data = await sharp(photo).rotate().resize(SIZE, photoHeight, { fit: 'cover', position: sharp.strategy.attention })
    .removeAlpha().toColourspace('srgb').raw().toBuffer()

  const light = (o: number) => data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114
  const histogram = new Uint32Array(256)
  for (let i = 0; i < data.length; i += 3) histogram[light(i) | 0]++
  const total = data.length / 3
  let sum = 0, low = 0, high = 255
  for (let i = 0; i < 256; i++) {
    sum += histogram[i]
    if (sum < total * 0.01) low = i
    if (sum < total * 0.985) high = i
  }

  const out = Buffer.alloc(SIZE * SIZE * 3)
  const noise = grain()
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE
    const down = smooth(tall ? 0.42 : 0.40, tall ? 0.86 : 0.76, v) * (tall ? 0.93 : 1)
    const top = (1 - smooth(0, 0.26, v)) * 0.42
    const cover = 1 - (1 - down) * (1 - top)
    for (let x = 0; x < SIZE; x++) {
      const o = (y * SIZE + x) * 3
      const g = noise()
      const l = y < photoHeight ? clamp((light(o) - low) / (high - low + 1)) : 0
      for (let c = 0; c < 3; c++) {
        let value = NIGHT[c]
        if (y < photoHeight) {
          const tone = l < 0.5 ? DARK[c] + (MID[c] - DARK[c]) * (l / 0.5) : MID[c] + (LIGHT[c] - MID[c]) * ((l - 0.5) / 0.5)
          value = tone * 0.76 + data[o + c] * 0.24 * [0.8, 0.85, 1][c]
        }
        out[o + c] = clamp(value + (NIGHT[c] - value) * cover + g, 0, 255)
      }
    }
  }
  return out
}

const asset = (...path: string[]) => readFile(join(process.cwd(), ...path))
const box = (style: CSSProperties, ...children: (ReactElement | string)[]) => createElement('div', { style: { display: 'flex', ...style } }, ...children)

/** The logo file, the small line and the title, the title as large as it fits. */
async function letters(eyebrow: string, title: string): Promise<Buffer> {
  const [fraunces, dmSans, logoFile] = await Promise.all([
    asset('src/lib/newsletter/fonts/Fraunces-Bold.ttf'), asset('src/lib/newsletter/fonts/DMSans-Bold.ttf'), asset('public/brand/white-logo.png'),
  ])
  const length = title.length
  const largest = length <= 14 ? 190 : length <= 26 ? 148 : length <= 48 ? 116 : 94
  const sizes = [190, 168, 148, 132, 116, 104, 94, 86, 78, 70, 62].filter(size => size <= largest)
  for (const size of sizes) {
    const picture = box(
      { flexDirection: 'column', justifyContent: 'flex-end', width: SIZE, height: SIZE, padding: `0 ${PAD}px ${PAD - 10}px` },
      ...(eyebrow === '' ? [] : [box({ fontFamily: 'DM Sans', fontSize: 32, letterSpacing: '.12em', color: '#F6B596', marginBottom: 18 }, eyebrow.toUpperCase())]),
      box({ fontFamily: 'Fraunces', fontSize: size, lineHeight: 1.06, letterSpacing: '-.01em', color: '#FDFAF7', maxWidth: SIZE - 2 * PAD, textWrap: 'balance' }, title),
    )
    const png = Buffer.from(await new ImageResponse(picture, {
      width: SIZE, height: SIZE,
      fonts: [{ name: 'Fraunces', data: fraunces, weight: 700 }, { name: 'DM Sans', data: dmSans, weight: 700 }],
    }).arrayBuffer())
    const { info } = await sharp(png).trim({ threshold: 0 }).toBuffer({ resolveWithObject: true })
    const fits = info.height <= (length <= 14 ? 450 : 480) && info.width <= SIZE - 2 * PAD + 6
    if (!fits && size !== sizes.at(-1)) continue
    const logo = await sharp(logoFile).resize({ width: 340 }).toBuffer()
    return sharp(png).composite([{ input: logo, left: PAD, top: 72 }]).png().toBuffer()
  }
  throw new Error('no size for the title')
}

export async function composeGraphic(photo: Buffer, eyebrow: string, title: string): Promise<Buffer> {
  const [under, over] = await Promise.all([background(photo), letters(eyebrow, title)])
  return sharp(under, { raw: { width: SIZE, height: SIZE, channels: 3 } }).composite([{ input: over }])
    .jpeg({ quality: 84, progressive: true, mozjpeg: true }).toBuffer()
}

/** The stored "Photo + title" of this newsletter, made now when it is not there yet. Null while it has no photo or title. */
export async function graphicOf(hero: NewsletterHero): Promise<{ path: string; alt: string } | null> {
  const [eyebrow, title] = [hero.eyebrow.trim(), hero.title.trim()]
  if (hero.photo == null || title === '') return null
  const name = createHash('sha256').update(JSON.stringify([LOOK, hero.photo.path, eyebrow, title])).digest('hex').slice(0, 40)
  const path = `hero/${name}.jpg`
  if (!(await imageExists(path))) {
    const photo = await readImage(hero.photo.path)
    if (photo == null) throw new Error('the photo of the top graphic is missing')
    await storeImage(path, await composeGraphic(photo, eyebrow, title), 'image/jpeg')
  }
  return { path, alt: eyebrow === '' ? title : `${eyebrow}: ${title}` }
}
