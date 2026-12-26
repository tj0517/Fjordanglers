/** What Destinations and Quality say when there is nothing to show (FA-A.41). */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))

import { computeReadiness } from '@fa/core/destinations/readiness'
import { resolvePeriod } from '@fa/core/numbers/period'
import { DestinationsScreen } from '@/components/destinations/destinations-screen'
import { QualityScreen } from '@/components/quality/quality-screen'

const comparison = { period: resolvePeriod({}, '2026-12-26'), rows: [], noRate: 0 }
const countries = computeReadiness({ guides: [], prices: [], pages: [] }, '2026-12-26')

describe('nothing to show', () => {
  it('no inquiry for another country: the agreed sentence; with one, the country instead', () => {
    const html = (asked: { country: string; inquiries: number }[]) => renderToStaticMarkup(<DestinationsScreen destinations={{ countries, asked }} comparison={comparison} />)
    expect(html([])).toContain('No inquiries for other countries.')
    expect(html([{ country: 'Canada', inquiries: 1 }])).not.toContain('No inquiries for other countries.')
    expect(html([{ country: 'Canada', inquiries: 1 }])).toContain('1 inquiry')
  })

  it('no clients: "0 of 0" and no percentage', () => {
    const data = { toAsk: [], reviewed: [], problems: [], guides: [], left: { reviews: 0, trips: 0, percent: null } }
    const html = renderToStaticMarkup(<QualityScreen data={data} year="2026" now={0} />)
    for (const text of ['No one to ask.', 'No problems.', '0 of 0']) expect(html).toContain(text)
    expect(html).not.toMatch(/%<|NaN/)
  })
})
