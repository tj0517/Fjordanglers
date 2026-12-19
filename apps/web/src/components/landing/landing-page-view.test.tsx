// @vitest-environment jsdom
/**
 * Renderer of pages built from sections (FA-7.01): the registry draws what it knows and skips the
 * rest, logged, without taking the page down; an empty field is never drawn.
 *
 * Red proofs: an unknown type, a type name that exists on Object.prototype, `items` failing the
 * type's schema and a rich_text without a body are each skipped, while the valid section next to
 * them still renders. Raw HTML and a javascript: link in a body never reach the DOM.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { EMPTY_LANDING_REFS, type LandingPage, type LandingSection } from '@fa/db/shared/landing/page'

vi.mock('@/components/layout/nav', () => ({ SiteNav: () => null }))
vi.mock('@/components/layout/footer', () => ({ SiteFooter: () => null }))

import LandingPageView from './landing-page-view'

let errorSpy: ReturnType<typeof vi.spyOn>
beforeEach(() => { errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); errorSpy.mockRestore() })

function section(overrides: Partial<LandingSection>): LandingSection {
  return {
    id: 'sec', type: 'rich_text', position: 0, visible: true, background: 'cream',
    eyebrow: null, heading: null, subtitle: null, body: 'Body text.', photos: [], items: [],
    ...overrides,
  }
}

function page(sections: LandingSection[], overrides: Partial<LandingPage> = {}): LandingPage {
  return {
    id: 'p', hubSlug: 'iceland', slug: 'example', metaTitle: 'T', metaDescription: 'D', h1: 'Example page',
    heroDescription: null, heroGallery: [], cta: null, visible: true, updatedAt: '2026-12-06T00:00:00Z',
    sections, refs: EMPTY_LANDING_REFS, ...overrides,
  }
}

describe('section registry — skip what cannot be drawn, render the rest', () => {
  it('red: unknown type, prototype name, bad items and missing body are skipped; the valid one renders', () => {
    const { container } = render(
      <LandingPageView page={page([
        section({ id: 'ok', position: 0, heading: 'Valid section', body: 'Valid body.' }),
        section({ id: 'unknown', position: 1, type: 'mystery_box', heading: 'Unknown type' }),
        section({ id: 'proto', position: 2, type: 'constructor', heading: 'Prototype name' }),
        section({ id: 'bad-items', position: 3, heading: 'Bad items', items: [{ title: 'not allowed' }] }),
        section({ id: 'not-array', position: 4, heading: 'Items not an array', items: { title: 'x' } }),
        section({ id: 'no-body', position: 5, heading: 'No body', body: null }),
      ])} />,
    )

    const drawn = Array.from(container.querySelectorAll('section')).map(s => s.textContent)
    expect(drawn).toHaveLength(1)
    expect(drawn[0]).toContain('Valid section')
    for (const text of ['Unknown type', 'Prototype name', 'Bad items', 'Items not an array', 'No body']) {
      expect(container.textContent).not.toContain(text)
    }

    const logged = errorSpy.mock.calls.map((c: unknown[]) => String(c[0]))
    expect(logged).toHaveLength(5)
    expect(logged[0]).toMatch(/iceland\/example: section unknown skipped — unknown type "mystery_box"/)
    expect(logged[1]).toMatch(/section proto skipped — unknown type "constructor"/)
    expect(logged[2]).toMatch(/section bad-items \(rich_text\) skipped — items: rich_text takes no items/)
    expect(logged[3]).toMatch(/section not-array \(rich_text\) skipped — items:/)
    expect(logged[4]).toMatch(/section no-body \(rich_text\) skipped — body:/)
  })

  it('the page itself still renders when every section is skipped', () => {
    const { container } = render(<LandingPageView page={page([section({ type: 'mystery_box' })])} />)
    expect(container.querySelector('h1')?.textContent).toBe('Example page')
    expect(container.querySelectorAll('section')).toHaveLength(0)
  })
})

describe('empty = absent, never a placeholder', () => {
  it('no hero description, CTA, gallery, eyebrow, heading or subtitle → no element for them', () => {
    const { container } = render(<LandingPageView page={page([section({ body: 'Only a body.' })])} />)
    const header = container.querySelector('header')
    expect(header?.querySelectorAll('p, a, ul, img')).toHaveLength(0)
    const sec = container.querySelector('section')
    expect(sec?.querySelector('h2')).toBeNull()
    expect(sec?.textContent).toBe('Only a body.')
  })

  it('filled fields are drawn', () => {
    const { container } = render(
      <LandingPageView page={page(
        [section({ eyebrow: 'Eyebrow', heading: 'Heading', subtitle: 'Subtitle' })],
        { heroDescription: 'Hero text', cta: { label: 'Send an inquiry', href: '#inquiry' } },
      )} />,
    )
    expect(container.querySelector('header')?.textContent).toContain('Hero text')
    expect(container.querySelector('header a')?.getAttribute('href')).toBe('#inquiry')
    expect(container.querySelector('section h2')?.textContent).toBe('Heading')
    expect(container.querySelector('section')?.textContent).toContain('Eyebrow')
    expect(container.querySelector('section')?.textContent).toContain('Subtitle')
  })
})

describe('Markdown body — no raw HTML, no unsafe links', () => {
  it('red: <script>, <img onerror> and a javascript: link never reach the DOM', () => {
    const { container } = render(
      <LandingPageView page={page([section({
        body: 'Text <script>alert(1)</script> and <img src=x onerror="alert(2)">\n\n[click](javascript:alert(3)) and [ok](/iceland)\n\n![photo](https://example.com/x.jpg)',
      })])} />,
    )
    const sec = container.querySelector('section')
    expect(sec?.querySelector('script')).toBeNull()
    expect(sec?.querySelector('img')).toBeNull()
    const hrefs = Array.from(sec?.querySelectorAll('a') ?? []).map(a => a.getAttribute('href'))
    expect(hrefs).toContain('/iceland')
    expect(hrefs.some(h => h != null && h.startsWith('javascript:'))).toBe(false)
  })
})

describe('preview marks hidden sections', () => {
  it('preview → banner + "Hidden section"; public view → neither', () => {
    const sections = [section({ id: 'h', visible: false, heading: 'Draft' })]
    const preview = render(<LandingPageView page={page(sections, { visible: false })} preview />)
    expect(preview.container.textContent).toContain('this page is hidden')
    expect(preview.container.textContent).toContain('Hidden section')
    cleanup()
    const pub = render(<LandingPageView page={page([section({ heading: 'Live' })])} />)
    expect(pub.container.textContent).not.toContain('Admin preview')
    expect(pub.container.textContent).not.toContain('Hidden section')
  })
})
