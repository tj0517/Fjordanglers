// @vitest-environment jsdom
/**
 * FA-7.13 — the funnel on the CMS look of an experience page.
 *
 *   • version 3 goes to GA4 as '3' (red proof: the old mapping `version === 2 ? '2' : '1'` sent '1');
 *     versions 1 and 2 still go as '1' and '2';
 *   • `measure={false}` (the admin preview) sends nothing at all — no experience_view, no
 *     section_view, no form_open, no form_step — while the form still gets page_version / page_slug.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { ExperienceFunnelProvider, useExperienceFunnel, type ExperienceFunnel } from './experience-funnel'

type GtagCall = [command: string, action: string, params: Record<string, unknown>]

let gtag: ReturnType<typeof vi.fn>
let observed: Element[] = []
let observerCallback: IntersectionObserverCallback | null = null

class FakeIntersectionObserver {
  constructor(callback: IntersectionObserverCallback) { observerCallback = callback }
  observe(target: Element) { observed.push(target) }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  observed = []
  observerCallback = null
  gtag = vi.fn()
  vi.stubGlobal('gtag', gtag)
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const probe: { seen: ExperienceFunnel | null } = { seen: null }
function Probe({ onSeen }: { onSeen: (f: ExperienceFunnel | null) => void }) {
  onSeen(useExperienceFunnel())
  return <section data-section-type="faq">faq</section>
}

function mount(version: 1 | 2 | 3, measure?: boolean) {
  probe.seen = null
  render(
    <ExperienceFunnelProvider version={version} slug="seed-salmon-week" sections={{ faq: '[data-section-type="faq"]' }} measure={measure}>
      <Probe onSeen={f => { probe.seen = f }} />
    </ExperienceFunnelProvider>,
  )
}

const params = (action: string) => (gtag.mock.calls as GtagCall[]).filter(([, a]) => a === action).map(([, , p]) => p)

describe('page_version sent to GA4', () => {
  it.each([[1, '1'], [2, '2'], [3, '3']] as const)('version %s → page_version %s', (version, sent) => {
    mount(version)
    expect(params('experience_view')).toEqual([expect.objectContaining({ page_version: sent, page_slug: 'seed-salmon-week' })])
    expect(probe.seen?.inquiryFields).toEqual({ page_version: version, page_slug: 'seed-salmon-week' })
  })
})

describe('measure={false} — the admin preview', () => {
  it('sends no GA4 event at all, but the form still gets page_version 3 and the plain slug', () => {
    mount(3, false)
    act(() => {
      probe.seen?.formOpen()
      probe.seen?.formStep({ step: 'trip', step_index: 0, total_steps: 3 })
    })
    // Nothing is even observed for section_view.
    expect(observed).toEqual([])
    expect(observerCallback).toBeNull()
    expect(gtag).not.toHaveBeenCalled()
    expect(probe.seen?.inquiryFields).toEqual({ page_version: 3, page_slug: 'seed-salmon-week' })
  })

  it('control: the same provider with measure on sends experience_view, form_open and form_step', () => {
    mount(3)
    act(() => {
      probe.seen?.formOpen()
      probe.seen?.formStep({ step: 'trip', step_index: 0, total_steps: 3 })
    })
    expect((gtag.mock.calls as GtagCall[]).map(([, a]) => a)).toEqual(['experience_view', 'form_open', 'form_step'])
    expect(observed).toHaveLength(1)
  })
})
