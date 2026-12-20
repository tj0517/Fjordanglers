// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, screen } from '@testing-library/react'
import { primaryButtonStyle, SALMON } from '../ui'
import { TripCard } from '../trip-card'

/**
 * White text on the orange buttons reaches 3:1 (tj, 2026-11-29): the shared CTA (PrimaryButton,
 * primaryButtonStyle) and the trip card's "View trip" both sit on SALMON_CTA. Read from the real
 * style / the rendered card, so a fill or text colour changed back fails here.
 */

afterEach(cleanup)

/** `#RRGGBB` or `rgb(r, g, b)` → [r, g, b]. */
function rgb(color: string): [number, number, number] {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (hex) return [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16), parseInt(hex[3]!, 16)]
  const fn = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3])]
  throw new Error(`not a colour: ${color}`)
}

function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = rgb(c).map(v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('orange CTA contrast', () => {
  it('the shared CTA has white text at 3:1 or more', () => {
    expect(primaryButtonStyle.color).toBe('#FFFFFF')
    expect(contrast(String(primaryButtonStyle.color), String(primaryButtonStyle.background))).toBeGreaterThanOrEqual(3)
  })

  it('the trip card\'s "View trip" has white text at 3:1 or more', () => {
    render(<TripCard trip={{ slug: 'x', href: '/experiences/x', name: 'Trip', region: '', cover: null, species: [], priceText: 'from €1' }} />)
    const cta = screen.getByRole('link', { name: 'View trip' })
    expect(cta.style.color).toBe('rgb(255, 255, 255)')
    expect(contrast(cta.style.color, cta.style.background)).toBeGreaterThanOrEqual(3)
  })

  it('the helper is not lenient: white on the old fill (SALMON) is below 3:1', () => {
    expect(contrast('#FFFFFF', SALMON)).toBeLessThan(3)
  })
})
