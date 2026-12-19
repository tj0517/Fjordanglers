import { describe, expect, it } from 'vitest'
import { PREVIEW_LINK_MINUTES, signPreviewToken, verifyPreviewToken } from './preview-link'
import { sameSecret } from './shared-secret'

const SECRET = 'a'.repeat(40)
const PAGE = 'a1300000-0000-4000-8000-000000000001'
const OTHER = 'a1300000-0000-4000-8000-000000000002'
const NOW = new Date('2026-12-19T12:00:00Z')
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const token = signPreviewToken(SECRET, PAGE, NOW)

describe('a signed preview link', () => {
  it('opens its page until it expires', () => {
    expect(verifyPreviewToken(SECRET, token, NOW)?.pageId).toBe(PAGE)
    expect(verifyPreviewToken(SECRET, token, later(PREVIEW_LINK_MINUTES - 1))?.pageId).toBe(PAGE)
  })

  it.each<[string, string | null, unknown, Date]>([
    ['expired', SECRET, token, later(PREVIEW_LINK_MINUTES)],
    ['no token', SECRET, undefined, NOW],
    ['no signature', SECRET, token.split('.').slice(0, 2).join('.'), NOW],
    ['a changed signature', SECRET, token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA'), NOW],
    ['moved to another page', SECRET, token.replace(PAGE, OTHER), NOW],
    ['given a later hour', SECRET, token.replace(/\.(\d{10})\./, (_, s: string) => `.${Number(s) + 600}.`), NOW],
    ['signed for longer than the panel does', SECRET, signPreviewToken(SECRET, PAGE, later(60)), NOW],
    ['another secret', 'b'.repeat(40), token, NOW],
    ['no secret configured', null, token, NOW],
    ['a list', SECRET, [token], NOW],
  ])('RED: %s is refused', (_name, secret, given, now) => {
    expect(verifyPreviewToken(secret, given, now)).toBeNull()
  })

  it('RED: nothing is signed without a secret or for something that is not a page id', () => {
    expect(() => signPreviewToken('', PAGE, NOW)).toThrow()
    expect(() => signPreviewToken(SECRET, '../admin', NOW)).toThrow()
  })

  it('RED: a token is not the secret of the refresh route', () => {
    expect(sameSecret(token, SECRET)).toBe(false)
    expect(sameSecret(SECRET, SECRET)).toBe(true)
  })
})
