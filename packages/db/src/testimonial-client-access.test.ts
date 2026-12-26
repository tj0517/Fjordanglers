/**
 * FA-A.39 — `testimonials.inquiry_id` (migration 20261226110000_fa_a39_testimonial_client.sql).
 *
 * The link is optional, points at a real inquiry, and disappears without taking the review with it. The
 * table stays closed to the browser keys: nobody but the service role learns which client a review is about.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAnonTestClient } from './testing/anon-client'
import { localPsql } from './testing/guide-facts'
import { seedSessionClient } from './testing/seed-session'
import { createServiceClient } from './server'

const REVIEW = 'a3900000-0000-4000-8000-000000000001'
const INQUIRY = 'a3900000-0000-4000-8000-000000000002'
const svc = createServiceClient()

const clean = () => localPsql(`delete from public.testimonials where id = '${REVIEW}'; delete from public.inquiries where id = '${INQUIRY}';`)

beforeAll(() => {
  clean()
  const made = localPsql(`
    insert into public.inquiries (id, angler_name, angler_email) values ('${INQUIRY}', 'Test Client', 'fa-a39-client@example.invalid');
    insert into public.testimonials (id, quote, author_name, source, inquiry_id) values ('${REVIEW}', 'A test review.', 'Test', 'direct', '${INQUIRY}');`)
  expect(made.err).toBe('')
})
afterAll(clean)

describe('the client of a review', () => {
  it('RED: an inquiry that does not exist is refused', async () => {
    const { error } = await svc.from('testimonials').update({ inquiry_id: 'a3900000-0000-4000-8000-0000000000ff' }).eq('id', REVIEW)
    expect(error?.code).toBe('23503')
    expect(error?.message).toContain('testimonials_inquiry_id_fkey')
  })

  it.each([
    ['nobody signed in', async () => createAnonTestClient()],
    ['an angler', async () => seedSessionClient('angler')],
    ['staff with a browser key', async () => seedSessionClient('staff')],
  ])('RED: %s cannot read or write it', async (_who, client) => {
    const db = await client()
    const read = await db.from('testimonials').select('inquiry_id').eq('id', REVIEW)
    expect(read.error?.code).toBe('42501')
    const write = await db.from('testimonials').update({ inquiry_id: null }).eq('id', REVIEW)
    expect(write.error?.code).toBe('42501')
  })

  it('deleting the inquiry keeps the review, without a client', async () => {
    expect(localPsql(`select inquiry_id from public.testimonials where id = '${REVIEW}'`).out).toBe(INQUIRY)
    expect(localPsql(`delete from public.inquiries where id = '${INQUIRY}'`).err).toBe('')
    const { data, error } = await svc.from('testimonials').select('quote, inquiry_id').eq('id', REVIEW).single()
    expect(error).toBeNull()
    expect(data).toEqual({ quote: 'A test review.', inquiry_id: null })
  })
})
