/**
 * FA-S.01 (tj 2026-12-13, option 1) — the Closer's SMS rules are an `agent_knowledge` kind.
 *
 * Against the live local database (migration 20261213010000):
 *   - the migration seeds exactly one active `sms_rules` entry, global (no country, no guide)
 *   - RED: an `sms_rules` entry with a country is refused by agent_knowledge_global_shape
 *   - RED: a second active `sms_rules` entry is refused by agent_knowledge_one_active_sms_rules
 *   - an inactive second entry is allowed (a draft tj can switch to)
 */

import { describe, it, expect, afterAll } from 'vitest'
import { createServiceClient } from '@/lib/supabase/server'

const TITLE_TAG = 'FA-S.01 sms_rules test'

afterAll(async () => {
  await createServiceClient().from('agent_knowledge').delete().eq('title', TITLE_TAG)
})

describe('FA-S.01 — agent_knowledge kind sms_rules', () => {
  it('the migration seeds one active, global sms_rules entry', async () => {
    const { data, error } = await createServiceClient()
      .from('agent_knowledge')
      .select('kind, country, guide_id, active, body')
      .eq('kind', 'sms_rules')
      .eq('active', true)
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data![0]).toMatchObject({ country: null, guide_id: null })
    expect(data![0]!.body.length).toBeGreaterThan(0)
  })

  it('RED: an sms_rules entry with a country is refused by agent_knowledge_global_shape', async () => {
    const { error } = await createServiceClient()
      .from('agent_knowledge')
      .insert({ kind: 'sms_rules', country: 'Iceland', title: TITLE_TAG, body: 'x', active: false })
    expect(error?.message).toContain('agent_knowledge_global_shape')
  })

  it('RED: a second active sms_rules entry is refused; an inactive one is allowed', async () => {
    const svc = createServiceClient()
    const active = await svc
      .from('agent_knowledge')
      .insert({ kind: 'sms_rules', title: TITLE_TAG, body: 'second', active: true })
    expect(active.error?.message).toContain('agent_knowledge_one_active_sms_rules')

    const inactive = await svc
      .from('agent_knowledge')
      .insert({ kind: 'sms_rules', title: TITLE_TAG, body: 'draft', active: false })
    expect(inactive.error).toBeNull()
  })
})
