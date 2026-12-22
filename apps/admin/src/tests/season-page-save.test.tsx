/**
 * FA-7.20 — the panel's "2027 page" save, against the real local Auth and database: what staff saves
 * with the switch on is what the public read returns; with the switch off the public read is empty.
 * The one fake is Next's request scope (a cookie jar, `revalidatePath`). The page row is put back after
 * every case. The only file in this app that switches the page.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServiceClient } from '@fa/db/server'
import type { Database } from '@fa/db/database.types'
import { getSeasonPage } from '@fa/db/season-page'

const jar = vi.hoisted(() => new Map<string, string>())
vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { jar.set(name, value) },
  }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

import { signIn } from '@/actions/auth'
import { saveSeasonPageTexts } from '@/actions/season-page'

const db = createServiceClient()
const STAFF = { email: 'staff@seed.test', password: 'seed-staff-password-2026' }
const ANGLER = { email: 'angler@seed.test', password: 'seed-angler-password-2026' }
type Row = Pick<Database['public']['Tables']['site_pages']['Row'], 'visible' | 'texts' | 'updated_at' | 'updated_by'>
let before: Row
let startedAt = ''

async function signInAs({ email, password }: { email: string; password: string }) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  await expect(signIn({ email: '', errors: {} }, data)).rejects.toThrow('NEXT_REDIRECT')
}

beforeAll(async () => {
  const read = await db.from('site_pages').select('visible, texts, updated_at, updated_by').eq('slug', '2027').single()
  if (read.data == null) throw new Error('no /2027 row in the local database')
  before = read.data
})
beforeEach(() => { jar.clear(); startedAt = new Date().toISOString() })
afterEach(async () => {
  await db.from('site_pages').update(before).eq('slug', '2027')
  await db.from('audit_log').delete().eq('table_name', 'site_pages').gte('changed_at', startedAt)
})

describe('the "2027 page" save', () => {
  it('switch on: a fresh public read returns the saved text; switch off: it is gone again', async () => {
    await signInAs(STAFF)
    const texts = { ...(before.texts as Record<string, unknown>), heroText: 'Saved from the panel just now.' }

    expect(await saveSeasonPageTexts({ texts, visible: true })).toEqual({ ok: true })
    expect((await getSeasonPage())?.heroText).toBe('Saved from the panel just now.')

    expect(await saveSeasonPageTexts({ texts, visible: false })).toEqual({ ok: true })
    expect(await getSeasonPage()).toBeNull()
  })

  it('RED: an account without a panel role cannot switch the page on', async () => {
    await db.from('site_pages').update({ visible: false }).eq('slug', '2027')
    await signInAs(ANGLER)
    await expect(saveSeasonPageTexts({ texts: before.texts, visible: true })).rejects.toThrow()
    expect(await getSeasonPage()).toBeNull()
  })
})
