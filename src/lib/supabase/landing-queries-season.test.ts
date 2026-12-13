/**
 * The hub season calendar (tj 2026-12-13) against the local Supabase stack, after the migrations:
 * 20261213000500 moved Iceland's calendar to `hub_season_calendars`, 20261213000600 hid the
 * "What you fish for" cards of /iceland/day-trips. Read through the admin preview (the local pages
 * are hidden); the guard is the real requireAdmin() with the seed admin's session. Writes nothing.
 *
 *   ‣ trips, day-trips and multi-day: no where_when keeps months or species of its own; each page's
 *     refs carry the hub's one calendar.
 *   ‣ the forms' species, first source that has any: the page's own visible species_cards → the
 *     calendar's species → the hub's species_cards. The calendar's order (Atlantic salmon first)
 *     differs from the cards' (Brown trout first), so the source shows in the answer.
 *   ‣ salmon-day: its salmon_weeks is untouched by the migrations.
 */
import { vi, describe, it, expect } from 'vitest'
import { createClient as createSupabase, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}))

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
}))

let admin: SupabaseClient<Database> | null = null
async function adminClient(): Promise<SupabaseClient<Database>> {
  if (admin != null) return admin
  const client = createSupabase<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email: 'admin@seed.test', password: 'seed-admin-password-2026' })
  if (error != null) throw new Error(`seed admin sign-in failed: ${error.message}`)
  admin = client
  return client
}

vi.mock('@/lib/supabase/server', async importOriginal => {
  const original = await importOriginal<typeof import('@/lib/supabase/server')>()
  return { ...original, createClient: () => adminClient() }
})

import { createServiceClient } from '@/lib/supabase/server'
import { getLandingPagePreview } from './landing-queries'

const CALENDAR_SPECIES = ['Atlantic salmon', 'Arctic char', 'Brown trout', 'Sea trout']

async function storedCalendar() {
  const { data } = await createServiceClient().from('hub_season_calendars').select('months, species').eq('hub_slug', 'iceland').single()
  return data!
}

describe('Iceland’s one season calendar', () => {
  it('no where_when of the hub keeps months or species of its own; initial_month stays per page', async () => {
    const { data } = await createServiceClient()
      .from('landing_sections').select('items, landing_pages!inner(slug, hub_slug)').eq('type', 'where_when').eq('landing_pages.hub_slug', 'iceland')
    const bySlug = Object.fromEntries((data ?? []).map(r => [r.landing_pages.slug, r.items]))
    expect(Object.keys(bySlug).sort()).toEqual(['day-trips', 'multi-day', 'trips'])
    for (const items of Object.values(bySlug)) {
      const content = (items as Record<string, unknown>[])[0]!
      expect(Object.keys(content).sort()).toEqual(['info', 'initial_month'])
    }
  })

  for (const slug of ['trips', 'day-trips', 'multi-day']) {
    it(`${slug}: the page's refs carry the hub calendar as stored`, async () => {
      const page = await getLandingPagePreview('iceland', slug)
      const stored = await storedCalendar()
      expect(page!.refs.seasonCalendar?.months.map(m => m.month)).toEqual((stored.months as { month: number }[]).map(m => m.month))
      expect(page!.refs.seasonCalendar?.species.map(s => s.name)).toEqual(CALENDAR_SPECIES)
    })
  }
})

describe('the forms’ species', () => {
  it('day-trips: its species_cards are hidden, so its form offers the calendar’s 4 species, in the calendar’s order', async () => {
    const page = await getLandingPagePreview('iceland', 'day-trips')
    const cards = page!.sections.filter(s => s.type === 'species_cards')
    expect(cards.map(s => s.visible)).toEqual([false])
    expect(page!.refs.species).toEqual(CALENDAR_SPECIES)
  })

  it('trips (no species_cards): the calendar comes before the hub’s cards (which would start with Brown trout)', async () => {
    const page = await getLandingPagePreview('iceland', 'trips')
    expect(page!.sections.some(s => s.type === 'species_cards')).toBe(false)
    expect(page!.refs.species).toEqual(CALENDAR_SPECIES)
  })

  it('a page with visible species_cards of its own still offers those (multi-day, locally)', async () => {
    const page = await getLandingPagePreview('iceland', 'multi-day')
    expect(page!.sections.some(s => s.type === 'species_cards' && s.visible)).toBe(true)
    expect(page!.refs.species).toEqual(['Brown trout', 'Arctic char', 'Atlantic salmon', 'Sea trout'])
  })
})

describe('salmon-day is not touched', () => {
  it('its salmon_weeks holds its own season grid, as the local migrations wrote it (prod has Krzychu’s later edit)', async () => {
    const page = await getLandingPagePreview('iceland', 'salmon-day')
    const weeks = page!.sections.filter(s => s.type === 'salmon_weeks')
    expect(weeks).toHaveLength(1)
    const species = ((weeks[0]!.items as Record<string, unknown>[])[0]!.species as { name: string; best_months: number[]; good_months: number[] }[])
    expect(species.map(s => [s.name, s.best_months, s.good_months])).toEqual([
      ['Atlantic salmon', [7, 8], [6, 9]],
      ['Sea trout', [8, 9], [7, 10]],
    ])
    expect(page!.sections.some(s => s.type === 'where_when')).toBe(false)
  })
})
