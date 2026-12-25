/** The old panel with clients who have no e-mail (FA-A.37): the header, the list of clients for an unmatched message, and its search. */
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('@/actions/messages', () => ({ matchUnmatchedMessage: vi.fn(), bulkMatchUnmatchedMessages: vi.fn() }))
const typed = vi.hoisted(() => ({ query: '' }))
vi.mock('react', async original => {
  const real = await original<typeof import('react')>()
  // The first '' of the component is its search field: this is what a person typed there.
  let given = false
  return { ...real, useState: (initial: unknown) => {
    if (initial === '' && !given && typed.query !== '') { given = true; return [typed.query, () => {}] }
    return real.useState(initial)
  } }
})

import { InquiryHeader } from '../[id]/InquiryHeader'
import { UnmatchedLinker } from './UnmatchedLinker'

const client = (id: string, over: object) => ({ id, angler_name: id, angler_email: null, angler_phone: null, status: 'new', created_at: '2026-12-10T13:02:00Z', ...over })
const inquiries = [client('Bo Sample', {}), client('Anna Example', { angler_email: 'anna@example.test' })]
const html = () => renderToStaticMarkup(<UnmatchedLinker unmatchedId="m" inquiries={inquiries} onClose={() => {}} />)

it('shows them, and a search by e-mail does not break on them', () => {
  expect(html()).toContain('Bo Sample')
  expect(html()).not.toContain('null')
  typed.query = 'anna@'
  const found = html()
  expect(found).toContain('Anna Example')
  expect(found).not.toContain('Bo Sample')
})

it('the header of the card', () => {
  const header = renderToStaticMarkup(<InquiryHeader name="Bo Sample" email={null} phone={null} status="new" statusLine={null} handover={null}
    facts={{ trip: null, country: null, group: null, dates: null, guide: null, commission: null }} />)
  expect(header).toContain('Bo Sample')
  expect(header).not.toContain('null')
})
