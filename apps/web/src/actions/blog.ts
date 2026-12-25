'use server'

/**
 * Blog editor actions of the old panel (FA-1.84). Only an admin writes: `requireAdmin()` first, then the
 * write both panels share (`@fa/db/blog-write`, FA-A.39), which holds the rules and the audit row. The
 * browser keys have no write path to `blog_posts` (FA-1.83 migration).
 */
import { requireAdmin } from '@fa/db/auth/guards'
import * as blog from '@fa/db/blog-write'
import type { BlogPostPayload, BlogStatus } from '@fa/db/shared/blog/editor'
import { siteWriter } from '@/lib/cms/site-writer'

export async function saveBlogPost(id: string | null, payload: BlogPostPayload): Promise<blog.BlogActionResult> {
  const { userId } = await requireAdmin()
  return blog.saveBlogPost(siteWriter(userId), id, payload)
}

export async function setBlogPostStatus(id: string, status: BlogStatus): Promise<blog.BlogActionResult> {
  const { userId } = await requireAdmin()
  return blog.setBlogPostStatus(siteWriter(userId), id, status)
}
