/**
 * Design pass 2, batch 8 — POST /api/events takes the stepped forms' funnel:
 * form_step_view / form_step_complete with the step number and the form type, both or neither.
 * (The DB has the same rule: web_events_step_fields_check.)
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const insertMock = vi.fn()
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({ from: (table: string) => ({ insert: (row: unknown) => insertMock(table, row) }) }),
}))

import { POST } from './route'

let n = 0
const path = (): string => `/steps/${++n}`
const beacon = (body: unknown) => new NextRequest('http://localhost/api/events', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

beforeEach(() => { insertMock.mockReset(); insertMock.mockResolvedValue({ error: null }) })

describe('POST /api/events — form steps', () => {
  it.each(['form_step_view', 'form_step_complete'])('%s with step and form type → stored with both', async event => {
    const res = await POST(beacon({ event, path: path(), step: 2, form_type: 'plan_form' }))
    expect(res.status).toBe(204)
    const [table, row] = insertMock.mock.calls[0] as [string, Record<string, unknown>]
    expect(table).toBe('web_events')
    expect(row).toMatchObject({ event, step: 2, form_type: 'plan_form' })
  })

  it('red: a page view\'s row names neither column — it still goes in on a database without them (migration not yet run)', async () => {
    const res = await POST(beacon({ event: 'page_view', path: path() }))
    expect(res.status).toBe(204)
    const row = (insertMock.mock.calls[0] as [string, Record<string, unknown>])[1]
    expect(row).not.toHaveProperty('step')
    expect(row).not.toHaveProperty('form_type')
  })

  it.each([
    ['a step event without its step', { event: 'form_step_view', form_type: 'suggestion' }],
    ['a step event without its form type', { event: 'form_step_complete', step: 1 }],
    ['a page view with a step', { event: 'page_view', step: 1, form_type: 'suggestion' }],
    ['a step out of range', { event: 'form_step_view', step: 0, form_type: 'suggestion' }],
    ['an unknown form type', { event: 'form_step_view', step: 1, form_type: 'popup' }],
  ])('red: %s → refused, nothing stored', async (_, body) => {
    const res = await POST(beacon({ path: path(), ...body }))
    expect(res.status).toBe(400)
    expect(insertMock).not.toHaveBeenCalled()
  })

  // Measurement on the pages built from sections (tj 2026-12-14): form_open / form_submit name the form.
  it.each(['form_open', 'form_submit'])('%s with a form type → stored with the form type and no step', async event => {
    const res = await POST(beacon({ event, path: path(), form_type: 'suggestion' }))
    expect(res.status).toBe(204)
    const row = (insertMock.mock.calls[0] as [string, Record<string, unknown>])[1]
    expect(row).toMatchObject({ event, form_type: 'suggestion' })
    expect(row).not.toHaveProperty('step')
  })

  it('form_open without a form type (the v1 widget) → stored as before, no form_type column', async () => {
    const res = await POST(beacon({ event: 'form_open', path: path() }))
    expect(res.status).toBe(204)
    expect((insertMock.mock.calls[0] as [string, Record<string, unknown>])[1]).not.toHaveProperty('form_type')
  })

  it.each([
    ['a page view with a form type', { event: 'page_view', form_type: 'suggestion' }],
    ['form_submit with a step', { event: 'form_submit', step: 3, form_type: 'suggestion' }],
  ])('red: %s → refused, nothing stored', async (_, body) => {
    const res = await POST(beacon({ path: path(), ...body }))
    expect(res.status).toBe(400)
    expect(insertMock).not.toHaveBeenCalled()
  })
})
