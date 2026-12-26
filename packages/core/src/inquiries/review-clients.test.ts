/** "Find client" of the review form (FA-A.39), against the real local database. */
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createTestInquiries } from '@fa/db/testing/inquiries'
import { findReviewClients } from './review-clients'

const TAG = `Zqx${Date.now()}`
let made: Awaited<ReturnType<typeof createTestInquiries>>
beforeAll(async () => {
  made = await createTestInquiries([
    { row: { angler_name: `Anna ${TAG}`, angler_country: 'PL', trip_country: 'Iceland', created_at: '2026-10-01T10:00:00Z' } },
    { row: { angler_name: `Anna ${TAG}`, angler_country: 'ZZ', created_at: '2026-11-01T10:00:00Z' }, ai: { trip_location: null } },
    { row: { angler_name: `Bo 100% ${TAG}`, created_at: '2026-09-01T10:00:00Z' } },
  ])
})
afterAll(() => made.remove())

it('finds by a part of the name, the newest first, with only what the form needs', async () => {
  const found = await findReviewClients(`anna ${TAG.toLowerCase()}`)
  expect(found).toEqual([
    { id: made.ids[1], name: `Anna ${TAG}`, country: null, tripCountry: null, since: expect.stringMatching(/^2026-11-01/) },
    { id: made.ids[0], name: `Anna ${TAG}`, country: 'PL', tripCountry: 'Iceland', since: expect.stringMatching(/^2026-10-01/) },
  ])
})

it('RED: signs that mean "anything" to the database are letters here', async () => {
  expect((await findReviewClients(`100% ${TAG}`)).map(c => c.id)).toEqual([made.ids[2]])
  expect(await findReviewClients(`Anna_${TAG}`)).toEqual([])
  expect(await findReviewClients(`%${TAG}`)).toEqual([])
})
