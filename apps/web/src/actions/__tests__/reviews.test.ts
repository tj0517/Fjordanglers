/**
 * Review actions — FA-1.59.
 *
 * submitReview stores the publication consent it is given (never a default),
 * emits review.submitted with it, and rejects input that does not pass zod.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  tables:  {} as Record<string, Record<string, unknown>[]>,
  updates: [] as { table: string; values: Record<string, unknown>; id: unknown }[],
}))

vi.mock('@fa/db/server', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      const filters: [string, unknown][] = []
      const find = () => (db.tables[table] ?? []).filter(r => filters.every(([c, v]) => r[c] === v))
      const api = {
        select:      () => api,
        eq:          (col: string, val: unknown) => { filters.push([col, val]); return api },
        maybeSingle: async () => ({ data: find()[0] ?? null, error: null }),
        single:      async () => ({ data: find()[0] ?? null, error: null }),
        update: (values: Record<string, unknown>) => ({
          eq: async (_col: string, id: unknown) => {
            db.updates.push({ table, values, id })
            return { error: null }
          },
        }),
      }
      return api
    },
  }),
}))

vi.mock('@fa/db/auth/guards', async importOriginal => ({
  ...(await importOriginal<typeof import('@fa/db/auth/guards')>()),
  requireToken: vi.fn().mockResolvedValue({ id: 'rev-1' }),
}))

vi.mock('@fa/core/events/emit', () => ({
  emitEvent: vi.fn().mockResolvedValue('evt-1'),
}))

import { emitEvent } from '@fa/core/events/emit'
import { submitReview, type ReviewSubmitInput } from '../reviews'

const mockEmitEvent = vi.mocked(emitEvent)

const validInput = (over: Partial<ReviewSubmitInput> = {}): ReviewSubmitInput => ({
  overallRating: 5,
  comment: 'Spotted every fish first.',
  publishConsent: false,
  ...over,
})

beforeEach(() => {
  db.tables = {
    inquiries: [
      { id: 'inq-with-page', experience_page_id: 'exp-1' },
      { id: 'inq-no-page', experience_page_id: null },
    ],
    reviews: [{ id: 'rev-1', inquiry_id: 'inq-with-page', token: 'tok-1', submitted_at: null }],
  }
  db.updates = []
  mockEmitEvent.mockClear()
})

describe('submitReview — FA-1.59', () => {
  it('consent ticked → publish_consent true, publish_consent_at set, event carries it', async () => {
    const result = await submitReview('token', validInput({ publishConsent: true }))

    expect(result).toEqual({ ok: true })
    expect(db.updates).toHaveLength(1)
    expect(db.updates[0].values).toMatchObject({ publish_consent: true })
    expect(db.updates[0].values.publish_consent_at).toBeTypeOf('string')
    expect(mockEmitEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        inquiryId: 'inq-with-page',
        type:      'review.submitted',
        payload:   { publish_consent: true },
      }),
    )
  })

  it('consent unticked → publish_consent false, publish_consent_at NULL, event carries false', async () => {
    const result = await submitReview('token', validInput({ publishConsent: false }))

    expect(result).toEqual({ ok: true })
    expect(db.updates[0].values).toMatchObject({ publish_consent: false, publish_consent_at: null })
    expect(mockEmitEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: 'review.submitted', payload: { publish_consent: false } }),
    )
  })

  it('a missing consent field is rejected by zod — nothing is written', async () => {
    const withoutConsent: Partial<ReviewSubmitInput> = validInput()
    delete withoutConsent.publishConsent
    const result = await submitReview('token', withoutConsent as ReviewSubmitInput)

    expect(result.ok).toBe(false)
    expect(db.updates).toHaveLength(0)
    expect(mockEmitEvent).not.toHaveBeenCalled()
  })

  it('a rating out of range is rejected by zod — nothing is written', async () => {
    const result = await submitReview('token', validInput({ overallRating: 9, publishConsent: true }))

    expect(result.ok).toBe(false)
    expect(db.updates).toHaveLength(0)
  })

  it('a photo that is not a URL is rejected by zod — nothing is written', async () => {
    const result = await submitReview('token', validInput({ mediaUrls: ['javascript:alert(1)'], publishConsent: true }))

    expect(result.ok).toBe(false)
    expect(db.updates).toHaveLength(0)
  })
})
