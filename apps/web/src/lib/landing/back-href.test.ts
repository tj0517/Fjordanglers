/**
 * Design pass 4, pkt 7 — the page's back link (`back_href`, /admin/pages → "Back button"): a site path
 * or an https address, empty = no button. The same rule as CHECK landing_pages_back_href_shape.
 */
import { describe, it, expect } from 'vitest'
import { landingPageColumns, landingPagePayloadSchema } from '@fa/db/shared/landing/editor'

const base = {
  metaTitle: 'T', metaDescription: 'D', h1: 'H', heroDescription: '', heroGallery: [],
  ctaLabel: '', ctaHref: '', visible: false,
}

describe('page settings — the back link', () => {
  it('a site path is saved; empty is saved as no button', () => {
    const ok = landingPagePayloadSchema.parse({ ...base, backHref: ' /iceland/trips ' })
    expect(landingPageColumns(ok).back_href).toBe('/iceland/trips')
    expect(landingPageColumns(landingPagePayloadSchema.parse(base)).back_href).toBeNull()
  })

  it('red: an anchor, a protocol-relative or a javascript: link is refused', () => {
    for (const bad of ['#inquiry', '//evil.example', 'javascript:alert(1)', 'iceland/trips']) {
      const r = landingPagePayloadSchema.safeParse({ ...base, backHref: bad })
      expect(r.success, bad).toBe(false)
      expect(r.error?.issues[0]?.path).toEqual(['backHref'])
    }
  })
})
