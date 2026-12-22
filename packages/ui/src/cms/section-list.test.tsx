// @vitest-environment jsdom
/** FA-A.33 — the page editor says when a visible "Your guides" shows visitors nobody. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { LandingSectionList, type SectionRow } from './section-list'
import { TestCms } from './testing'

afterEach(cleanup)

const guides: SectionRow = { id: 's1', typeLabel: 'Guides', heading: 'Your guides', background: 'grain', visible: true, renders: true, shared: null, shareable: true }
const show = (row: Partial<SectionRow>) =>
  render(<TestCms actions={{}}><LandingSectionList pageId="p1" sections={[{ ...guides, ...row }]} types={[]} /></TestCms>)

describe('a “Your guides” with nobody to show', () => {
  it('says so, once, also where the content does not fit the type (an empty list under a country)', () => {
    show({ noGuide: true, renders: false })
    expect(screen.getByTestId('no-guide').textContent).toContain('No guide is shown to visitors here')
    expect(screen.queryByText(/does not fit its type/)).toBeNull()
  })

  it('says nothing when somebody is shown; other broken content keeps its own message', () => {
    show({ noGuide: false })
    expect(screen.queryByTestId('no-guide')).toBeNull()
    cleanup()
    show({ renders: false })
    expect(screen.getByText(/does not fit its type/)).toBeTruthy()
  })
})
