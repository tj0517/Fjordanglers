import { describe, expect, it } from 'vitest'
import { isWaitingUpload, keptPhotoPath, layoutOfPhoto, UPLOADED_PHOTO_PATH, uploadedPhotoPath } from './content-photos'

const ID = '0b1c2d3e-0000-4000-8000-000000000001'
const at = (width: number, height: number) => `https://x.supabase.co/storage/v1/object/public/guide-photos/${keptPhotoPath('testimonials', ID, { width, height })}`

describe('photos of articles and reviews', () => {
  it.each([[600, 900, 'vertical'], [900, 600, 'horizontal'], [800, 800, 'vertical']])('%i × %i stands %s', (width, height, layout) => {
    expect(layoutOfPhoto(at(width, height))).toBe(layout)
  })

  it('says nothing about a photo it did not name', () => {
    for (const url of ['https://x.supabase.co/a/testimonials/0b1c.jpg', `https://x/${ID}-tall.jpg?x=1`, `https://x/${ID}-wide.png`]) expect(layoutOfPhoto(url)).toBeNull()
  })

  it('RED: only a path the server itself makes is an upload, and an upload is no picture for a page', () => {
    const path = uploadedPhotoPath('blog', ID, 'jpg')
    expect(path).toMatch(UPLOADED_PHOTO_PATH)
    expect(isWaitingUpload(`https://x/guide-photos/${path}`)).toBe(true)
    expect(isWaitingUpload(at(1, 1))).toBe(false)
    for (const bad of [`guides/upload/${ID}.jpg`, `blog/${ID}.jpg`, `blog/upload/../${ID}.jpg`, `blog/upload/${ID}.gif`, `${path}\n`, `/${path}`]) expect(UPLOADED_PHOTO_PATH.test(bad), bad).toBe(false)
  })
})
