// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, screen, fireEvent } from '@testing-library/react'
import { CREAM, PrimaryButton, guideFirstName, primaryButtonStyle } from '../ui'
import { CardGrid, GuidePortrait, SplitSection, StepCard, portraitColumns } from '../cards'
import { Slider } from '../slider'
import { SeasonPicker } from '../season-picker'

/**
 * FA-7.03 — the 3D style (docs/design/iceland-2026-12/STYLE.md §3, §5) and tj's decisions D1–D6
 * recorded in docs/tasks/FA-7.03.md.
 */

afterEach(cleanup)

describe('.b3d classes in globals.css (STYLE §3)', () => {
  const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
  it.each([
    ['.b3d', '#0A2E4D'], ['.b3d-o', '#E67E50'], ['.b3d-cr', '#F3EDE4'],
  ])('%s is 1.5px %s with 5px right and bottom', (cls, colour) => {
    const rule = new RegExp(`^\\${cls}\\s*\\{ border: 1\\.5px solid ${colour}; border-right-width: 5px; border-bottom-width: 5px; \\}$`, 'm')
    expect(css).toMatch(rule)
  })
})

describe('guideFirstName (D4)', () => {
  it.each([
    ['Kristina Placko', 'Kristina'],
    ['Kristina Placko & Daryl Paskell', 'Kristina & Daryl'],
    ['  Jón   Þór  ', 'Jón'],
    ['Madonna', 'Madonna'],
  ])('%j → %j', (full, first) => expect(guideFirstName(full)).toBe(first))
})

/** `#RRGGBB` → relative luminance. */
function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(s => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

describe('PrimaryButton edges (STYLE §3, D1, D2)', () => {
  it('on a light surface: the navy 3D edge, white text, no inline border to beat the class', () => {
    render(<PrimaryButton href="/x">Go</PrimaryButton>)
    const a = screen.getByRole('link', { name: 'Go' })
    expect(a.className).toMatch(/(^| )b3d( |$)/)
    expect(a.style.border).toBe('')
    expect(a.style.color).toBe('rgb(255, 255, 255)')
  })

  it('on grain or a dark photo: the cream 3D edge and cream text, still 3:1 on the fill', () => {
    render(<PrimaryButton href="/x" dark>Go</PrimaryButton>)
    const a = screen.getByRole('link', { name: 'Go' })
    expect(a.className).toMatch(/(^| )b3d-cr( |$)/)
    expect(a.className).not.toMatch(/(^| )b3d( |$)/)
    expect(a.style.color).toBe('rgb(253, 250, 247)')
    expect(contrast(CREAM, String(primaryButtonStyle.background))).toBeGreaterThanOrEqual(3)
  })

  it('the helper is not lenient: PAGE_BG text on the fill would be below 3:1', () => {
    expect(contrast('#F3EDE4', String(primaryButtonStyle.background))).toBeLessThan(3)
  })
})

describe('CardGrid never leaves one card alone on a row (STYLE §5)', () => {
  it.each([
    [2, 'sm:grid-cols-2'], [3, 'md:grid-cols-3'], [4, 'sm:grid-cols-2 lg:grid-cols-4'],
  ])('%i cards → %s', (count, cls) => {
    const { container } = render(<CardGrid count={count}><i /></CardGrid>)
    expect(container.firstElementChild!.className).toContain(cls)
  })

  it('narrow (next to a sidebar): two columns at most, so four steps are 2×2', () => {
    const { container } = render(<CardGrid count={4} narrow><i /></CardGrid>)
    expect(container.firstElementChild!.className).not.toMatch(/grid-cols-[34]/)
  })

  it.each([[5, 3], [6, 4], [7, 4], [8, 4], [9, 3], [10, 4]])('%i portraits → %i columns, last row not single', (n, cols) => {
    expect(portraitColumns(n)).toBe(cols)
    expect(n % portraitColumns(n)).not.toBe(1)
  })

  it('13 (one above a multiple of 12) has no clean split: 4 columns, the known exception', () => {
    expect(portraitColumns(13)).toBe(4)
  })
})

describe('StepCard and GuidePortrait', () => {
  it('a light step has the navy edge, a navy step the orange edge', () => {
    const { container } = render(<><StepCard number={1} title="A" /><StepCard number={3} title="B" navy /></>)
    const [light, navy] = Array.from(container.children)
    expect(light!.className).toMatch(/(^| )b3d( |$)/)
    expect(navy!.className).toMatch(/(^| )b3d-o( |$)/)
    expect(light!.textContent).toContain('01')
  })

  it('a portrait has no 3D edge, shows the first name and keeps the full name in alt', () => {
    const { container } = render(<GuidePortrait guide={{ fullName: 'Kristina Placko', photo: '/hub/kristina.jpg', base: 'Southland', slug: 'kristina' }} />)
    expect(container.querySelector('.b3d, .b3d-o, .b3d-cr')).toBeNull()
    expect(container.textContent).toContain('Kristina')
    expect(container.textContent).not.toContain('Placko')
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('Kristina Placko')
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/guides/kristina')
  })
})

describe('Slider (STYLE §5)', () => {
  it('scrolls natively with snap and no scrollbar; dots and two square arrows, prev disabled at the start', () => {
    const { container } = render(<Slider label="Plans"><p>A</p><p>B</p><p>C</p></Slider>)
    const track = container.querySelector('.no-scrollbar')!
    expect(track.className).toMatch(/snap-x/)
    expect(track.className).toMatch(/overflow-x-auto/)
    expect(screen.getAllByRole('button', { name: /^Slide \d$/ })).toHaveLength(3)
    const prev = screen.getByRole('button', { name: 'Previous' })
    const next = screen.getByRole('button', { name: 'Next' })
    expect((prev as HTMLButtonElement).disabled).toBe(true)
    expect((next as HTMLButtonElement).disabled).toBe(false)
    for (const arrow of [prev, next]) {
      expect(arrow.className).toMatch(/b3d/)
      expect(arrow.className).toMatch(/h-\[52px\] w-\[52px\]/)
      expect(arrow.querySelector('svg')).not.toBeNull()
      expect(arrow.textContent).toBe('')
    }
  })

  it('one slide: no dots, no arrows', () => {
    render(<Slider label="Plans"><p>A</p></Slider>)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('SeasonPicker (STYLE §5 "Kalendarz")', () => {
  const species = [
    { name: 'Atlantic salmon', photo: '/a.jpg', ratings: { 7: 'best' as const, 6: 'good' as const } },
    { name: 'Brown trout',     photo: '/b.jpg', ratings: { 6: 'best' as const } },
  ]
  const months = [{ month: 6, note: 'early fish' }, { month: 7, note: 'peak' }]

  it('the chosen month is orange with the 3D edge; best = a navy card with the orange 3D edge and white text, out of season = dashed and faded', () => {
    const { container } = render(<SeasonPicker months={months} species={species} initialMonth={7} />)
    const jul = screen.getByRole('button', { name: 'Jul' })
    expect(jul.getAttribute('aria-pressed')).toBe('true')
    expect(jul.className).toMatch(/b3d/)
    expect(screen.getByRole('button', { name: 'Jun' }).className).not.toMatch(/b3d/)
    const tiles = container.querySelectorAll('[data-rating]')
    expect(tiles[0]!.getAttribute('data-rating')).toBe('best')
    // tj's pick at the design PR's close (2026-12-08): navy, the standard full orange edge, white name.
    expect(tiles[0]!.className).toMatch(/(^| )b3d-o( |$)/)
    expect((tiles[0] as HTMLElement).style.background).toBe('rgb(10, 46, 77)')
    expect(tiles[0]!.querySelector<HTMLElement>('h3')!.style.color).toBe('rgb(255, 255, 255)')
    expect(tiles[1]!.getAttribute('data-rating')).toBe('off')
    expect(tiles[1]!.className).not.toMatch(/b3d/)
    expect((tiles[1] as HTMLElement).style.opacity).toBe('0.7')
    expect((tiles[1] as HTMLElement).style.border).toContain('dashed')
  })

  it('good = navy 3D edge and a navy label; best label white on orange (design pass 2)', () => {
    const { container } = render(<SeasonPicker months={months} species={species} initialMonth={6} />)
    const [best, good] = [...container.querySelectorAll<HTMLElement>('[data-rating]')]
    expect(good!.getAttribute('data-rating')).toBe('good')
    expect(good!.className).toMatch(/(^| )b3d( |$)/)
    expect(good!.className).not.toMatch(/b3d-o/)
    const tag = (tile: HTMLElement) => tile.querySelector<HTMLElement>('[data-testid="season-rating-tag"]')!.style
    expect(tag(best!).color).toBe('rgb(255, 255, 255)')
    expect(tag(best!).background).toBe('rgb(217, 112, 63)')
    expect(tag(good!).color).toBe('rgb(10, 46, 77)')
  })

  it('picking another month re-rates the tiles, best first (design pass 2026-12-08)', () => {
    const { container } = render(<SeasonPicker months={months} species={species} initialMonth={7} />)
    fireEvent.click(screen.getByRole('button', { name: 'Jun' }))
    const ratings = Array.from(container.querySelectorAll('[data-rating]')).map(t => t.getAttribute('data-rating'))
    expect(ratings).toEqual(['best', 'good'])
    expect(container.textContent).toContain('June')
  })
})

describe('SplitSection (STYLE §5 "split")', () => {
  it('numbered list with navy circles and the last one orange; one photo with at most two floating cards; no 3D edge', () => {
    const { container } = render(
      <SplitSection
        label="Where you stay"
        title="Lodges"
        items={[{ title: 'One' }, { title: 'Two', text: 'T' }, { title: 'Three' }]}
        photo={{ src: '/hub/nz-trout-net.jpg', alt: 'Photo' }}
        cards={[{ title: 'Card A' }, { title: 'Card B', text: 'x' }, { title: 'Card C' }]}
      />,
    )
    const circles = Array.from(container.querySelectorAll('ol li > span[aria-hidden="true"]')) as HTMLElement[]
    expect(circles.map(c => c.textContent)).toEqual(['1', '2', '3'])
    expect(circles.map(c => c.style.background)).toEqual(['rgb(10, 46, 77)', 'rgb(10, 46, 77)', 'rgb(230, 126, 80)'])
    expect(container.textContent).toContain('Card B')
    expect(container.textContent).not.toContain('Card C')
    expect(container.querySelectorAll('img')).toHaveLength(1)
    expect(container.querySelector('.b3d, .b3d-o, .b3d-cr')).toBeNull()
  })
})
