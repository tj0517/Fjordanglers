// @vitest-environment jsdom
/**
 * /for-guides (docs/design/for-guides-2026-11/PartnerGuides.dc.html): the sections in the mockup's
 * order, its copy, the live inquiry count (hidden without one), the anchors the buttons scroll to,
 * and the partner links falling back to #join while they are TODO.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, cleanup, within } from '@testing-library/react'

vi.mock('next/navigation', () => ({ usePathname: () => '/for-guides' }))
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image in jsdom
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}))

import ForGuidesView from './for-guides-view'

afterEach(cleanup)

function hrefOf(root: HTMLElement, name: string | RegExp): string | null {
  return within(root).getByRole('link', { name }).getAttribute('href')
}

describe('ForGuidesView', () => {
  it('renders hero → why → how → FAQ → join, in that order', () => {
    const { container } = render(<ForGuidesView inquiryCount={93} />)
    const blocks = Array.from(container.querySelectorAll('[data-block]')).map(el => el.getAttribute('data-block'))
    expect(blocks).toEqual(['hero', 'why', 'how-it-works', 'faq', 'join'])
    expect(container.querySelector('#how')?.getAttribute('data-block')).toBe('how-it-works')
    expect(container.querySelector('#join')?.getAttribute('data-block')).toBe('join')
  })

  it('hero: eyebrow, H1 with the italic second half, lead, two buttons, trust line with the live count', () => {
    const { getByRole, getByTestId, container } = render(<ForGuidesView inquiryCount={93} />)
    const hero = container.querySelector<HTMLElement>('[data-block="hero"]')!
    expect(hero.textContent).toContain('For guides')
    const h1 = getByRole('heading', { level: 1 })
    expect(h1.textContent).toBe('You guide. We bring the anglers.')
    expect(h1.querySelector('span')?.style.fontStyle).toBe('italic')
    expect(hero.textContent).toContain('Free to join. We find the clients, answer them, sell the trip and hand you a confirmed booking. You set your prices and fish.')
    expect(hrefOf(hero, 'Book a 20-minute call')).toBe('#join')
    expect(hrefOf(hero, 'How it works')).toBe('#how')
    expect(getByTestId('for-guides-inquiries').textContent).toBe('93 angler inquiries in the last 12 weeks')
  })

  it('no count (failed read) or zero → no trust line at all', () => {
    const { queryByTestId, unmount } = render(<ForGuidesView inquiryCount={null} />)
    expect(queryByTestId('for-guides-inquiries')).toBeNull()
    unmount()
    expect(render(<ForGuidesView inquiryCount={0} />).queryByTestId('for-guides-inquiries')).toBeNull()
  })

  it('one inquiry reads in the singular', () => {
    expect(render(<ForGuidesView inquiryCount={1} />).getByTestId('for-guides-inquiries').textContent)
      .toBe('1 angler inquiry in the last 12 weeks')
  })

  it('nav CTA is "Become a partner" → #join', () => {
    const { getAllByRole } = render(<ForGuidesView inquiryCount={93} />)
    const ctas = getAllByRole('link', { name: 'Become a partner', hidden: true })
    expect(ctas.length).toBeGreaterThan(0)
    for (const cta of ctas) expect(cta.getAttribute('href')).toBe('#join')
  })

  it('why: three icon cards (light, navy 3D edge — FA-7.03) with their titles and points', () => {
    const { container } = render(<ForGuidesView inquiryCount={93} />)
    const why = container.querySelector<HTMLElement>('[data-block="why"]')!
    expect(why.textContent).toContain("Three reasons. That's the whole offer.")
    expect(Array.from(why.querySelectorAll('h3')).map(h => h.textContent)).toEqual([
      'It costs you nothing', 'We take the work off you', 'We bring you clients',
    ])
    expect(why.querySelectorAll('li')).toHaveLength(9)
    expect(why.querySelectorAll('.b3d')).toHaveLength(3)
    expect(why.querySelector('[class*="blur"]')).toBeNull()
    expect(why.textContent).toContain('Only when a client books: 10% of the guiding part. Accommodation and licences stay 100% yours.')
  })

  it('how it works: four steps, only step 2 highlighted (salmon, white text)', () => {
    const { container } = render(<ForGuidesView inquiryCount={93} />)
    const steps = Array.from(container.querySelectorAll<HTMLElement>('#how li'))
    expect(steps.map(li => li.querySelector('h3')?.textContent)).toEqual(['A client asks us', 'You tap yes', 'The client books', 'You guide'])
    expect(steps.map(li => li.dataset.highlight ?? null)).toEqual([null, 'true', null, null])
    expect(steps[1]!.style.background).toBe('rgb(230, 126, 80)')
    expect(steps[1]!.querySelector('h3')!.style.color).toBe('rgb(255, 255, 255)')
    for (const li of steps) expect(li.style.border).toBe('1.5px solid rgb(10, 46, 77)')
  })

  it('FAQ: the four questions, each in its own block, first open', () => {
    const { container } = render(<ForGuidesView inquiryCount={93} />)
    const items = Array.from(container.querySelectorAll<HTMLDetailsElement>('#faq details'))
    expect(items.map(d => d.querySelector('summary')?.textContent?.replace(/^\d\d/, ''))).toEqual([
      'Do you take 10% of my whole price?',
      'I work on net rates. Does that work?',
      'Do I have to work only with you?',
      "What if I am busy and can't answer?",
    ])
    expect(items.map(d => d.open)).toEqual([true, false, false, false])
  })

  it('join: white eyebrow and heading, call + WhatsApp buttons on #join while the links are TODO, three steps', () => {
    const { container } = render(<ForGuidesView inquiryCount={93} />)
    const join = container.querySelector<HTMLElement>('#join')!
    expect(join.querySelector('p')!.textContent).toBe('Join')
    expect(join.querySelector('p')!.style.color).toBe('rgb(255, 255, 255)')
    expect(join.querySelector('h2')!.style.color).toBe('rgb(255, 255, 255)')
    expect(hrefOf(join, 'Book a 20-minute call')).toBe('#join')
    expect(hrefOf(join, 'Message us on WhatsApp')).toBe('#join')
    expect(Array.from(join.querySelectorAll('ol li')).map(li => li.textContent?.replace(/^\d/, ''))).toEqual([
      'A 20-minute call with Tymon: your waters, season and prices.',
      'Accept the agreement with one message.',
      'Connect your calendar and send us a few photos.',
    ])
  })
})
