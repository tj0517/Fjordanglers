/**
 * The one photo shape {path, alt, focus} of pages built from sections (FA-7.01): what passes, what is
 * dropped (and logged) — a bad entry drops itself, never the list.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { parseLandingPhotos } from './photo'

const BASE = 'https://ref.supabase.co'
let errorSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => { errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { errorSpy.mockRestore() })

describe('parseLandingPhotos', () => {
  it('a valid photo gets its public URL in the landing bucket; focus defaults to the centre', () => {
    expect(parseLandingPhotos([{ path: 'iceland/day-trips/hero_1.jpg', alt: 'Sog river' }], BASE, 't')).toEqual([{
      path: 'iceland/day-trips/hero_1.jpg',
      alt: 'Sog river',
      focus: '50% 50%',
      url: 'https://ref.supabase.co/storage/v1/object/public/landing/iceland/day-trips/hero_1.jpg',
    }])
  })

  it('red: a space, path traversal, absolute paths, a URL as path, bad focus and a missing alt are dropped and logged; the good one stays', () => {
    const photos = parseLandingPhotos([
      { path: 'day trips/x.jpg', alt: '' },
      { path: '../guide-photos/x.jpg', alt: '' },
      { path: '/abs.jpg', alt: '' },
      { path: 'https://evil.example/x.jpg', alt: '' },
      { path: 'a//b.jpg', alt: '' },
      { path: 'ok.jpg', alt: '', focus: 'center; background:url(x)' },
      { path: 'ok.jpg', alt: '', focus: '120% 50%' },
      { path: 'no-alt.jpg' },
      { path: 'good.jpg', alt: 'Good', focus: '30% 70%' },
    ], BASE, 'page iceland/x hero')
    expect(photos.map(p => p.path)).toEqual(['good.jpg'])
    expect(photos[0].focus).toBe('30% 70%')
    expect(errorSpy).toHaveBeenCalledTimes(8)
    expect(String(errorSpy.mock.calls[0][0])).toMatch(/page iceland\/x hero: photo 0 dropped/)
  })

  it('red: a value that is not an array yields no photos', () => {
    expect(parseLandingPhotos({ path: 'x.jpg', alt: '' }, BASE, 't')).toEqual([])
    expect(errorSpy).toHaveBeenCalledTimes(1)
  })
})
