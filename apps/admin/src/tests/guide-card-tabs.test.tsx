/**
 * The guide card's tabs (FA-A.32): `?tab=` chooses what is drawn, anything unknown is Details. Against
 * the real local database; the guard itself is tested in guides-access.test.tsx.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestGuide, type TestGuide } from '@fa/db/testing/guide-facts'

vi.mock('@/lib/panel-page', () => ({ staffPage: <T,>(page: T) => page }))

import GuideCardPage from '@/app/(panel)/guides/[id]/page'

let guide: TestGuide

beforeAll(async () => {
  guide = await createTestGuide('FA-A.32 tabs guide')
  await guide.propose('base', 'Taupō')
  await guide.proposePrice({ name: 'Half day', areaId: null, currency: 'NZD', validFrom: null, validTo: null, prices: [{ anglers: 2, priceCents: 60_000 }] })
})
afterAll(async () => { await guide.remove() })

const render = async (tab?: string) => renderToStaticMarkup(
  await GuideCardPage({ params: Promise.resolve({ id: guide.id }), searchParams: Promise.resolve({ tab }) }),
)

describe('the tabs of a guide card', () => {
  it('?tab=prices draws the price list and not the fields', async () => {
    const html = await render('prices')
    expect(html).toContain('aria-label="Price list"')
    expect(html).toContain('Half day')
    expect(html).not.toContain('data-field=')
  })

  it.each([undefined, 'xyz'])('?tab=%s draws Details', async (tab) => {
    const html = await render(tab)
    expect(html).toContain('data-field="base"')
    expect(html).not.toContain('aria-label="Price list"')
    expect(html).toMatch(/data-tab="details"[^>]*aria-current="page"|aria-current="page"[^>]*data-tab="details"/)
  })

  it('a tab counts the values that wait on it', async () => {
    const html = await render()
    for (const key of ['details', 'prices']) expect(html).toMatch(new RegExp(`data-tab="${key}"[^>]*>[A-Za-z]+<span[^>]*>1</span>`))
  })
})
