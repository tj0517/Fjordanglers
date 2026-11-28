import { describe, it, expect } from 'vitest'
import { PARTNER_LINKS, partnerHref } from './partner-links'

describe('partnerHref', () => {
  it('TODO / empty / non-https → #join', () => {
    for (const v of ['TODO', '', 'http://example.com', 'javascript:alert(1)', 'wa.me/48000']) expect(partnerHref(v)).toBe('#join')
  })
  it('a real https link is used as is', () => {
    expect(partnerHref('https://wa.me/48600000000?text=Hi')).toBe('https://wa.me/48600000000?text=Hi')
    expect(partnerHref('https://cal.com/fjordanglers/20min')).toBe('https://cal.com/fjordanglers/20min')
  })
  it('both links are still TODO (tj sets them)', () => {
    expect(PARTNER_LINKS).toEqual({ PARTNER_CALL_URL: 'TODO', PARTNER_WHATSAPP_URL: 'TODO' })
  })
})
