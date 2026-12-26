/** What the server makes of an uploaded file (FA-A.39): the type comes from the content. */
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { keptPhotoPath, layoutOfPhoto } from '@fa/db/shared/content-photos'
import { makePhoto, PhotoRefused } from '@/lib/photos'

const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#0A2E4D' } })
const layout = (size: { width: number; height: number }) => layoutOfPhoto(`/${keptPhotoPath('testimonials', '0b1c2d3e-0000-4000-8000-000000000001', size)}`)

describe('makePhoto', () => {
  it('portrait beside the quote, landscape above it, whatever the format', async () => {
    expect(layout(await makePhoto(await picture(60, 90).jpeg().toBuffer()))).toBe('vertical')
    expect(layout(await makePhoto(await picture(90, 60).png().toBuffer()))).toBe('horizontal')
    expect(layout(await makePhoto(await picture(60, 90).webp().toBuffer()))).toBe('vertical')
  })

  it('a phone photo lying on its side is stood up first, and loses what the camera wrote', async () => {
    const lying = await picture(90, 60).withExif({ IFD0: { Make: 'SECRET-CAMERA' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer()
    expect((await sharp(lying).metadata()).orientation).toBe(6)
    const photo = await makePhoto(lying)
    expect([photo.width, photo.height]).toEqual([60, 90])
    const after = await sharp(photo.jpeg).metadata()
    expect([after.format, after.orientation, after.exif]).toEqual(['jpeg', undefined, undefined])
  })

  it('a large photo is made smaller, a small one is not made larger', async () => {
    expect(await makePhoto(await picture(3000, 1500).jpeg().toBuffer())).toMatchObject({ width: 2000, height: 1000 })
    expect(await makePhoto(await picture(30, 20).jpeg().toBuffer())).toMatchObject({ width: 30, height: 20 })
  })

  it.each([
    ['text named .jpg', Buffer.from('not a picture at all')],
    ['a page with a script', Buffer.from('<html><script>alert(1)</script></html>')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>')],
    ['a PDF', Buffer.from('%PDF-1.7\n')],
    ['only the first bytes of a JPEG', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])],
    ['nothing', Buffer.alloc(0)],
  ])('RED: %s is refused', async (_what, file) => {
    await expect(makePhoto(file)).rejects.toBeInstanceOf(PhotoRefused)
  })
  it('RED: a GIF is refused', async () => {
    await expect(makePhoto(await picture(9, 9).gif().toBuffer())).rejects.toBeInstanceOf(PhotoRefused)
  })
})
