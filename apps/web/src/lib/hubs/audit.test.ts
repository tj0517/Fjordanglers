import { describe, it, expect } from 'vitest'
import { hubAuditDiff, type AuditedHub } from './audit'

const base: AuditedHub = { h1: 'Norway', season_months: [5, 6], peak_months: [6], species: [] }

describe('hubAuditDiff (FA-1.85, tj decision 1; FA-7.14: the four fields /admin/hubs edits)', () => {
  it('nothing changed → null, so the action writes no row', () => {
    expect(hubAuditDiff(base, { ...base })).toBeNull()
    expect(hubAuditDiff(base, { ...base, season_months: [5, 6] })).toBeNull()
  })

  it('only the changed fields, each in full, before and after', () => {
    const after = { ...base, h1: 'Norway, Properly', species: ['Atlantic salmon'] }
    expect(hubAuditDiff(base, after)).toEqual({
      old_data: { h1: 'Norway', species: [] },
      new_data: { h1: 'Norway, Properly', species: ['Atlantic salmon'] },
    })
  })

  it('a change of month order counts as a change', () => {
    expect(hubAuditDiff(base, { ...base, season_months: [6, 5] })).not.toBeNull()
  })
})
