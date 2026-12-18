/**
 * FA-7.16 — `isLandingPageVisible`, the proxy's check before a page move redirects: a sub-page is
 * asked by hub and slug (as before), a hub's own page (slug null, the Coyhaique → /patagonia move) by
 * hub and kind 'hub'. A failed read is "not visible", so the old address keeps being served.
 */
import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { isLandingPageVisible } from '@/lib/supabase/queries'

type Call = { method: string; args: unknown[] }

/** Records every chained call; `maybeSingle()` resolves with `result`. */
function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: Call[] = []
  const builder: Record<string, unknown> = {}
  for (const method of ['select', 'eq', 'is']) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args })
      return builder
    }
  }
  builder.maybeSingle = async () => result
  const client = { from: (table: string) => { calls.push({ method: 'from', args: [table] }); return builder } }
  return { client: client as unknown as SupabaseClient<Database>, calls }
}

const filters = (calls: Call[]) => calls.filter(c => c.method === 'eq' || c.method === 'is').map(c => `${c.method}(${c.args.join(',')})`)

describe('isLandingPageVisible', () => {
  it('a sub-page: filters hub, slug and visible — as before FA-7.16', async () => {
    const { client, calls } = fakeClient({ data: { id: 'p' }, error: null })
    expect(await isLandingPageVisible(client, 'iceland', 'trips')).toBe(true)
    expect(filters(calls).sort()).toEqual(['eq(hub_slug,iceland)', 'eq(slug,trips)', 'eq(visible,true)'])
  })

  it('a hub page (slug null): filters hub, kind hub, slug null and visible', async () => {
    const { client, calls } = fakeClient({ data: { id: 'h' }, error: null })
    expect(await isLandingPageVisible(client, 'patagonia', null)).toBe(true)
    expect(filters(calls).sort()).toEqual(['eq(hub_slug,patagonia)', 'eq(kind,hub)', 'eq(visible,true)', 'is(slug,)'])
  })

  it('red: no visible row, or a failed read → not visible', async () => {
    expect(await isLandingPageVisible(fakeClient({ data: null, error: null }).client, 'patagonia', null)).toBe(false)
    expect(await isLandingPageVisible(fakeClient({ data: null, error: { message: 'boom' } }).client, 'patagonia', null)).toBe(false)
  })
})
