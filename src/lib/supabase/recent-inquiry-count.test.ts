/**
 * getRecentInquiryCount — /for-guides' trust line: count(*) of inquiries created in the last 12 weeks,
 * read with the service role; any failure (an error, no count, no key at build) → null, never a number.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  result: { count: 93 as number | null, error: null as { message: string } | null },
  throwOnCreate: false,
  calls: [] as Array<{ key: string; table: string; gte: [string, string] | null }>,
}))

vi.mock('next/cache', () => ({ unstable_cache: (fn: () => Promise<unknown>) => fn }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url: string, key: string) => {
    if (h.throwOnCreate) throw new Error('supabaseKey is required.')
    return {
      from: (table: string) => {
        const call = { key, table, gte: null as [string, string] | null }
        h.calls.push(call)
        return {
          select: (_cols: string, opts: { count: string; head: boolean }) => {
            expect(opts).toEqual({ count: 'exact', head: true })
            return { gte: async (col: string, value: string) => { call.gte = [col, value]; return h.result } }
          },
        }
      },
    }
  },
}))

import { getRecentInquiryCount } from './queries'

beforeEach(() => {
  h.result = { count: 93, error: null }; h.throwOnCreate = false; h.calls = []
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-for-test'
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getRecentInquiryCount', () => {
  it('counts public.inquiries created in the last 12 weeks, with the service role', async () => {
    const before = Date.now()
    expect(await getRecentInquiryCount()).toBe(93)
    const call = h.calls[0]!
    expect(call.table).toBe('inquiries')
    expect(call.key).toBe('service-key-for-test')
    expect(call.gte![0]).toBe('created_at')
    const since = Date.parse(call.gte![1])
    expect(before - since).toBeGreaterThanOrEqual(84 * 86_400_000 - 1000)
    expect(before - since).toBeLessThanOrEqual(84 * 86_400_000 + 1000)
  })

  it('a database error → null', async () => {
    h.result = { count: null, error: { message: 'permission denied' } }
    expect(await getRecentInquiryCount()).toBeNull()
  })

  it('no count returned → null', async () => {
    h.result = { count: null, error: null }
    expect(await getRecentInquiryCount()).toBeNull()
  })

  it('no key (a build without the database) → null, not a throw', async () => {
    h.throwOnCreate = true
    expect(await getRecentInquiryCount()).toBeNull()
  })
})
