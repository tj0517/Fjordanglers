import { describe, expect, it } from 'vitest'
import { inquiryRef } from './ref'

describe('inquiryRef — the short number of an inquiry', () => {
  it('is FA- plus the first four characters of the id, in capitals', () => {
    expect(inquiryRef('754803b6-4e2b-4c1d-9a10-6f2f3f8f2b11')).toBe('FA-7548')
    expect(inquiryRef('a3f0c1d2-0000-4000-8000-000000000001')).toBe('FA-A3F0')
  })

  it('never carries more of the id than that', () => {
    expect(inquiryRef('ab-cdef01-2345')).toBe('FA-ABCD')
    expect(inquiryRef('x1')).toBe('FA-X1')
  })
})
