// @vitest-environment jsdom
/**
 * FA-7.05 — the water map's frame and the water slider (design pass 2026-12-08), as the page draws them.
 *
 *   - The cards are in the HTML from the first paint: name, kind, description, the guides who fish
 *     the water (first names), each card with the id `water-<id>`.
 *   - Picking (design pass): a water picked on the map marks its card; a click on a card sends the
 *     pick to the map (water-select.ts). Red: a pick of another water leaves this card unmarked.
 *   - The map's data is requested together with its code (prefetch.ts), and not before.
 *   - Fallback A (tj, 2026-12-07): when the browser has no WebGL, the map area is removed, the
 *     cards stay, and one `webgl` failure is reported. Red: with WebGL the frame stays.
 *   - Nothing of the map is loaded before the frame is near the screen.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup, waitFor, act, fireEvent } from '@testing-library/react'
import type { PageWater } from '@fa/db/shared/map/water'

const captureMessage = vi.fn()
vi.mock('@sentry/nextjs', () => ({ captureMessage: (...args: unknown[]) => captureMessage(...args) }))
const loadMap = vi.fn()
vi.mock('./water-map', () => {
  loadMap()
  return { default: () => <div data-testid="maplibre" /> }
})

import { WaterSection } from './water-section'
import { WATER_SELECT_EVENT, selectWater } from './water-select'

const JON = '9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c03'
const WATERS: PageWater[] = [
  { id: 'w1', name: 'Þingvallavatn', kind: 'lake', marker: [-21.14, 64.16], description: 'Iceland’s largest natural lake.', photos: [], guideIds: [JON] },
  { id: 'w2', name: 'Hólaá', kind: 'river', marker: [-20.63, 64.22], description: null, photos: [], guideIds: [] },
]
const GUIDES = { [JON]: { id: JON, firstName: 'Jon', base: 'Reykjavík', photo: null } }

let observe: (visible: boolean) => void
const fetchSpy = vi.fn(async () => new Response('{}'))
beforeEach(() => {
  fetchSpy.mockClear()
  vi.stubGlobal('fetch', fetchSpy)
  captureMessage.mockClear()
  loadMap.mockClear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  class FakeObserver {
    constructor(private cb: IntersectionObserverCallback) {
      observe = visible => this.cb([{ isIntersecting: visible } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
    }
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', FakeObserver)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

function withWebGL(available: boolean) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => (available ? {} : null)) as never)
}

function draw() {
  return render(<WaterSection waters={WATERS} guides={GUIDES} pagePath="/iceland/day-trips" preview={false} />)
}

describe('WaterSection', () => {
  it('draws a card per water — name, kind, description, guides — with the id a marker scrolls to', () => {
    withWebGL(true)
    const { container } = draw()
    const cards = container.querySelectorAll('li[id^="water-"]')
    expect([...cards].map(c => c.id)).toEqual(['water-w1', 'water-w2'])
    expect(cards[0]!.textContent).toContain('Þingvallavatn')
    expect(cards[0]!.textContent).toContain('Lake')
    expect(cards[0]!.textContent).toContain('Iceland’s largest natural lake.')
    expect(cards[0]!.textContent).toContain('Jon')
    expect(cards[1]!.textContent).not.toContain('Guides here')
  })

  it('loads no map code and asks for no map data until the frame is near; then both at once', async () => {
    withWebGL(true)
    const { container } = draw()
    expect(container.querySelector('[role="region"]')).not.toBeNull()
    expect(loadMap).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
    act(() => observe(true))
    await waitFor(() => expect(container.querySelector('[data-testid="maplibre"]')).not.toBeNull())
    expect(loadMap).toHaveBeenCalledTimes(1)
    const urls = fetchSpy.mock.calls.map(c => String((c as unknown[])[0]))
    expect(urls).toContain('/iceland/day-trips/waters')
    expect(urls.some(u => u.endsWith('/map/style.json'))).toBe(true)
  })

  it('a water picked on the map marks its card; a click on a card sends the pick to the map', () => {
    withWebGL(true)
    const { container } = draw()
    const card = (id: string) => container.querySelector(`#water-${id}`)!
    act(() => selectWater({ id: 'w2', from: 'map' }))
    expect(card('w2').hasAttribute('data-picked')).toBe(true)
    // red: the other card stays unmarked
    expect(card('w1').hasAttribute('data-picked')).toBe(false)

    const heard: unknown[] = []
    const listen = (e: Event) => heard.push((e as CustomEvent).detail)
    window.addEventListener(WATER_SELECT_EVENT, listen)
    fireEvent.click(card('w1').querySelector('button')!)
    window.removeEventListener(WATER_SELECT_EVENT, listen)
    expect(heard).toEqual([{ id: 'w1', from: 'card' }])
    expect(card('w1').hasAttribute('data-picked')).toBe(true)
    expect(card('w2').hasAttribute('data-picked')).toBe(false)
  })

  it('no WebGL: the map area is removed, the cards stay, one `webgl` failure is reported', async () => {
    withWebGL(false)
    const { container } = draw()
    act(() => observe(true))
    await waitFor(() => expect(container.querySelector('[role="region"]')).toBeNull())
    expect(container.querySelector('figure')).toBeNull()
    expect(container.querySelectorAll('li[id^="water-"]')).toHaveLength(2)
    expect(captureMessage).toHaveBeenCalledTimes(1)
    expect(captureMessage).toHaveBeenCalledWith('Water map failure: webgl', expect.objectContaining({ tags: { feature: 'water-map', failure: 'webgl' } }))
    expect(loadMap).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('red: with WebGL the same steps keep the map area and report nothing', async () => {
    withWebGL(true)
    const { container } = draw()
    act(() => observe(true))
    await waitFor(() => expect(container.querySelector('[data-testid="maplibre"]')).not.toBeNull())
    expect(container.querySelector('[role="region"]')).not.toBeNull()
    expect(captureMessage).not.toHaveBeenCalled()
  })
})
