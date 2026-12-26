'use server'

import { z } from 'zod'
import { requireStaff } from '@fa/db/auth/guards'
import * as blog from '@fa/db/blog-write'
import { panelWriter } from '@/lib/cms/panel-writer'

// The blog (FA-A.39). Each action: who is calling, then the shape of the input, then the write shared
// with the old panel, which checks the post itself. Arguments are `unknown`: anyone can post anything.

const BAD_INPUT = { success: false as const, error: 'Not saved: this value is not valid.' }

export async function savePost(input: unknown): Promise<blog.BlogActionResult> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ id: z.uuid().nullable(), post: z.unknown() }).safeParse(input)
  return parsed.success ? blog.saveBlogPost(panelWriter(userId), parsed.data.id, parsed.data.post) : BAD_INPUT
}

/** Publishes or withdraws what is stored: a withdrawal never waits for a field that needs fixing. */
export async function setPostStatus(input: unknown): Promise<blog.BlogActionResult> {
  const { userId } = await requireStaff()
  const parsed = z.strictObject({ id: z.uuid(), status: z.enum(['draft', 'published']) }).safeParse(input)
  return parsed.success ? blog.setBlogPostStatus(panelWriter(userId), parsed.data.id, parsed.data.status) : BAD_INPUT
}
