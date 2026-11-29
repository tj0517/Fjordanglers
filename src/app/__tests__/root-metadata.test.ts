/**
 * The site's titles carry no tagline (tj, 2026-11-29): a page's title + "| FjordAnglers", a page with
 * none just "FjordAnglers". The root layout sets no share title of its own, so `og:title` and
 * `twitter:title` fall back to the page's title instead of a site-wide tagline.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('next/font/local', () => ({ default: () => ({ variable: '' }) }))
vi.mock('@/components/ui/cookie-banner', () => ({ CookieBanner: () => null }))
vi.mock('@/components/analytics/GclidCapture', () => ({ GclidCapture: () => null }))
vi.mock('@/components/analytics/GoogleTags', () => ({ GoogleTags: () => null }))
vi.mock('../globals.css', () => ({}))

import { metadata } from '../layout'

describe('root metadata', () => {
  it('default title is the brand alone; pages get "<title> | FjordAnglers"', () => {
    expect(metadata.title).toEqual({ default: 'FjordAnglers', template: '%s | FjordAnglers' })
  })

  it('sets no share title, so og:title / twitter:title fall back to the page title', () => {
    expect(metadata.openGraph?.title).toBeUndefined()
    expect(metadata.twitter?.title).toBeUndefined()
  })

  it('no tagline anywhere in the root metadata', () => {
    expect(JSON.stringify(metadata)).not.toMatch(/who own the boat/i)
  })
})
