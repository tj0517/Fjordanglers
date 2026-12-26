'use server'

/**
 * Client reviews in the old panel (FA-1.68). Only an admin writes: `requireAdmin()` first, then the write
 * both panels share (`@fa/db/testimonials-write`, FA-A.39), which holds the rules and the audit row.
 */
import { requireAdmin } from '@fa/db/auth/guards'
import type { TestimonialPayload } from '@fa/db/shared/testimonials'
import * as testimonials from '@fa/db/testimonials-write'
import { siteWriter } from '@/lib/cms/site-writer'

type Result = Promise<testimonials.TestimonialActionResult>

export async function createTestimonial(payload: TestimonialPayload): Result {
  const { userId } = await requireAdmin()
  return testimonials.saveTestimonial(siteWriter(userId), null, payload)
}

export async function updateTestimonial(id: string, payload: TestimonialPayload): Result {
  const { userId } = await requireAdmin()
  if (typeof id !== 'string') return { success: false, error: 'Invalid review id' }
  return testimonials.saveTestimonial(siteWriter(userId), id, payload)
}

export async function setTestimonialActive(id: string, active: boolean): Result {
  const { userId } = await requireAdmin()
  return testimonials.setTestimonialActive(siteWriter(userId), id, active)
}

export async function moveTestimonial(id: string, direction: 'up' | 'down'): Result {
  const { userId } = await requireAdmin()
  return testimonials.moveTestimonial(siteWriter(userId), id, direction)
}
