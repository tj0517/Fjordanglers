import { describe, expect, it } from 'vitest'
import { GuideProfileSchema, missingForSite } from './profile'

const good = {
  full_name: ' Daryl Paskell ', country: 'New Zealand', city: '  ', bio: 'Two\nlines', languages: ['English', 'English'], fish_expertise: ['Brown Trout'],
  years_experience: 12, avatar_url: null, cover_url: null, landscape_url: null, instagram_url: 'instagram.com/daryl', youtube_url: '',
}
const read = (over: object) => GuideProfileSchema.safeParse({ ...good, ...over })
const refused = (over: object) => read(over).error?.issues.map(i => i.path[0])

describe('GuideProfileSchema (FA-A.33)', () => {
  it('trims, turns empty into null, drops repeats and completes a link', () => {
    expect(read({}).data).toEqual({
      ...good, full_name: 'Daryl Paskell', city: null, languages: ['English'], instagram_url: 'https://instagram.com/daryl', youtube_url: null,
    })
  })
  it.each([
    'https://www.youtube.com/@daryl', 'https://youtube.com/@daryl', 'https://m.youtube.com/@daryl', 'youtu.be/abc',
  ])('takes %s', url => { expect(refused({ youtube_url: url })).toBeUndefined() })
  it.each([
    'javascript:alert(1)', 'http://instagram.com/daryl', 'https://instagram.com', 'https://instagram.com.evil.test/daryl', 'https://evil.test/instagram.com', '@daryl', 'data:text/html,x',
  ])('RED: refuses the Instagram link %s', url => { expect(refused({ instagram_url: url })).toEqual(['instagram_url']) })
  it('RED: refuses no name, an unknown or no country, a wrong number of years, and a column that is not the form’s', () => {
    expect(refused({ full_name: '  ' })).toEqual(['full_name'])
    for (const country of ['', 'Atlantis']) expect(refused({ country })).toEqual(['country'])
    for (const years_experience of [-1, 1.5, 200, Number.NaN]) expect(refused({ years_experience })).toEqual(['years_experience'])
    expect(read({ status: 'active' }).success).toBe(false)
    expect(read({ stripe_account_id: 'acct_x' }).success).toBe(false)
  })
})

it('missingForSite names what a public profile lacks', () => {
  expect(missingForSite({ slug: null, country: ' ' })).toEqual(['address', 'country'])
  expect(missingForSite({ slug: 'a', country: 'Norway' })).toEqual([])
})
