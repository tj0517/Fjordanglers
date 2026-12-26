'use server'

import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import * as reviews from '@fa/db/testimonials-write'
import { findReviewClients, type ReviewClient } from '@fa/core/inquiries/review-clients'
import { panelWriter } from '@/lib/cms/panel-writer'

// Client reviews (FA-A.39). Each action: who is calling, then the shape of the input, then the write
// shared with the old panel, which checks the review itself. Arguments are `unknown`: anyone can post anything.

const BAD_INPUT = { success: false as const, error: 'Not saved: this value is not valid.' }

export async function saveReview(input: unknown): Promise<reviews.TestimonialActionResult> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ id: z.uuid().nullable(), review: z.unknown() }).safeParse(input)
  return parsed.success ? reviews.saveTestimonial(panelWriter(userId), parsed.data.id, parsed.data.review) : BAD_INPUT
}

export async function moveReview(input: unknown): Promise<reviews.TestimonialActionResult> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ id: z.uuid(), direction: z.enum(['up', 'down']) }).safeParse(input)
  return parsed.success ? reviews.moveTestimonial(panelWriter(userId), parsed.data.id, parsed.data.direction) : BAD_INPUT
}

export async function findClients(input: unknown): Promise<{ ok: true; clients: ReviewClient[] } | { ok: false; message: string }> {
  await requireStaff()
  const parsed = z.strictObject({ name: z.string().trim().min(2).max(100) }).safeParse(input)
  if (!parsed.success) return { ok: true, clients: [] }
  try {
    return { ok: true, clients: await findReviewClients(parsed.data.name) }
  } catch (error) {
    console.error('[admin/reviews] client search failed:', error instanceof Error ? error.message : error)
    return { ok: false, message: 'The clients could not be searched. Please try again.' }
  }
}
