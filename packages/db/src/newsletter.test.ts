/**
 * FA-7.20 — the sign-up functions (`newsletter.ts`) against the local stack: what a sign-up stores, what
 * the link in the mail can do and for how long, and who counts as season one crew in the panel.
 *
 * Every address here ends in @fa720-signup.test; the rows and inquiries are removed after each case.
 */
import { createHash, randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { confirmSignup, listSignups, newsletterRecipients, requestSignup, signUpConfirmed, signupStateOf, unconfirmSignup } from './newsletter'
import { createTestInquiries } from './testing/inquiries'
import { localPsql } from './testing/guide-facts'

const DOMAIN = '@fa720-signup.test'
const sql = (statement: string): string => {
  const r = localPsql(statement)
  if (!r.ok) throw new Error(r.err)
  return r.out
}
const row = (email: string, list = 'news') => JSON.parse(sql(
  `select coalesce(to_jsonb(s), 'null'::jsonb) from (select * from public.newsletter_signups where email = '${email}' and list = '${list}') s`) || 'null')
const signUp = (local: string, consentText = 'The words next to the button.', list: 'news' | 'season_one_crew' = 'news') =>
  requestSignup({ email: `${local}${DOMAIN}`, list, consentText, sourcePath: '/2027' })

let removeInquiries: (() => Promise<void>) | null = null
afterEach(async () => {
  sql(`delete from public.newsletter_signups where email like '%${DOMAIN}'`)
  await removeInquiries?.()
  removeInquiries = null
})

describe('requestSignup', () => {
  it('stores an unconfirmed sign-up with its consent text, in lower case, and only the hash of the token', async () => {
    const token = await signUp('  Ann.New')
    const stored = row(`ann.new${DOMAIN}`)

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(stored).toMatchObject({ list: 'news', consent_text: 'The words next to the button.', source_path: '/2027', confirmed_at: null })
    expect(stored.token_hash).toBe(createHash('sha256').update(token).digest('hex'))
    expect(JSON.stringify(stored)).not.toContain(token)
    const days = (new Date(stored.token_expires_at).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.99)
    expect(days).toBeLessThanOrEqual(7)
  })

  it('asking again replaces the link: the old one opens nothing, the new one works, still one row', async () => {
    const first = await signUp('again')
    const second = await signUp('again')

    expect(first).not.toBe(second)
    expect(await signupStateOf(first)).toEqual({ state: 'invalid', current: false, list: null })
    expect(await signupStateOf(second)).toEqual({ state: 'pending', current: true, list: 'news' })
    expect(sql(`select count(*) from public.newsletter_signups where email = 'again${DOMAIN}'`)).toBe('1')
  })

  it('an address already confirmed stays confirmed, with the consent it was confirmed under', async () => {
    await confirmSignup(await signUp('kept', 'The first words.'))
    const confirmed = row(`kept${DOMAIN}`)

    const again = await signUp('kept', 'Other words, later.')
    const after = row(`kept${DOMAIN}`)

    expect(after.confirmed_at).toBe(confirmed.confirmed_at)
    expect(after.consent_text).toBe('The first words.')
    expect(after.requested_at).toBe(confirmed.requested_at)
    expect(await signupStateOf(again)).toEqual({ state: 'confirmed', current: true, list: 'news' })
  })

  it('keeps the two lists apart for one address', async () => {
    await signUp('both', 'news words', 'news')
    const crew = await signUp('both', 'crew words', 'season_one_crew')
    expect(await signupStateOf(crew)).toEqual({ state: 'pending', current: true, list: 'season_one_crew' })
    expect(sql(`select string_agg(list || ':' || consent_text, ',' order by list) from public.newsletter_signups where email = 'both${DOMAIN}'`))
      .toBe('news:news words,season_one_crew:crew words')
  })
})

// FA-7.23 — the inquiry forms' checkbox.
describe('signUpConfirmed', () => {
  const tick = (email: string) => signUpConfirmed({ email, list: 'news', consentText: 'The checkbox.', sourcePath: '/iceland/trips' })

  it('a new address: on the list at once, in lower case, with the consent and its date; a second tick changes nothing', async () => {
    expect(await tick(` Box${DOMAIN} `)).toBe(true)
    const stored = row(`box${DOMAIN}`)
    expect(stored).toMatchObject({ list: 'news', consent_text: 'The checkbox.', source_path: '/iceland/trips' })
    expect(stored.confirmed_at).not.toBeNull()
    expect(stored.confirmed_at).toBe(stored.requested_at)
    expect(await newsletterRecipients()).toContain(`box${DOMAIN}`)

    expect(await tick(`box${DOMAIN}`)).toBe(false)
    expect(row(`box${DOMAIN}`)).toEqual(stored)
  })

  it('waiting for a link from /2027: confirmed under the checkbox, and the old link says "on the list"', async () => {
    const token = await signUp('waits')
    expect(await tick(`waits${DOMAIN}`)).toBe(true)
    expect(row(`waits${DOMAIN}`)).toMatchObject({ consent_text: 'The checkbox.', source_path: '/iceland/trips' })
    expect(await signupStateOf(token)).toEqual({ state: 'confirmed', current: true, list: 'news' })
  })

  it('RED: already confirmed: nothing in the row changes, its token included', async () => {
    await confirmSignup(await signUp('done'))
    const before = row(`done${DOMAIN}`)
    expect(await tick(`  Done${DOMAIN} `)).toBe(false)
    expect(row(`done${DOMAIN}`)).toEqual(before)
  })

  it('RED: a waiting crew sign-up of the same address stays unconfirmed', async () => {
    await signUp('crew', 'crew words', 'season_one_crew')
    expect(await tick(`crew${DOMAIN}`)).toBe(true)
    expect(row(`crew${DOMAIN}`, 'season_one_crew').confirmed_at).toBeNull()
  })
})

describe('confirmSignup and the link', () => {
  it('confirming sets confirmed_at; confirming twice keeps the first date', async () => {
    const token = await signUp('twice')
    expect(await confirmSignup(token)).toBe(`twice${DOMAIN}`)
    const first = row(`twice${DOMAIN}`).confirmed_at
    expect(first).not.toBeNull()
    expect(await signupStateOf(token)).toEqual({ state: 'confirmed', current: true, list: 'news' })

    await new Promise(resolve => setTimeout(resolve, 20))
    expect(await confirmSignup(token)).toBeNull()
    expect(row(`twice${DOMAIN}`).confirmed_at).toBe(first)
  })

  it('RED: an expired link confirms nothing and reads as invalid', async () => {
    const token = await signUp('expired')
    sql(`update public.newsletter_signups set token_expires_at = now() - interval '1 second' where email = 'expired${DOMAIN}'`)

    expect(await signupStateOf(token)).toEqual({ state: 'invalid', current: false, list: null })
    expect(await confirmSignup(token)).toBeNull()
    expect(row(`expired${DOMAIN}`).confirmed_at).toBeNull()
  })

  it('back to unconfirmed: that list only, and the next link confirms it again', async () => {
    await confirmSignup(await signUp('again'))
    await confirmSignup(await signUp('again', 'crew words', 'season_one_crew'))
    await unconfirmSignup(` Again${DOMAIN}`, 'news')
    expect(row(`again${DOMAIN}`).confirmed_at).toBeNull()
    expect(row(`again${DOMAIN}`, 'season_one_crew').confirmed_at).not.toBeNull()
    expect(await confirmSignup(await signUp('again'))).toBe(`again${DOMAIN}`)
  })

  it('RED: an unknown or malformed token confirms nothing and reads as invalid', async () => {
    const token = await signUp('stranger')
    const unknown = randomBytes(32).toString('base64url')

    for (const other of [unknown, 'short', `${token}x`, token.slice(0, 42) + '!', '']) {
      expect(await signupStateOf(other)).toEqual({ state: 'invalid', current: false, list: null })
      await confirmSignup(other)
    }
    expect(row(`stranger${DOMAIN}`).confirmed_at).toBeNull()
  })

  it('a confirmed link past its 7 days still says confirmed, but is no longer current', async () => {
    const token = await signUp('old')
    await confirmSignup(token)
    sql(`update public.newsletter_signups set token_expires_at = now() - interval '1 day' where email = 'old${DOMAIN}'`)
    expect(await signupStateOf(token)).toEqual({ state: 'confirmed', current: false, list: 'news' })
  })
})

describe('listSignups — season one booking', () => {
  it('is true only for an address with a deposit paid in 2026, whatever the letter case', async () => {
    const inquiries = await createTestInquiries([
      { row: { angler_email: `Crew.Member${DOMAIN.toUpperCase()}`, deposit_paid_at: '2026-06-12T12:00:00Z' } },
      { row: { angler_email: `late${DOMAIN}`, deposit_paid_at: '2027-01-02T12:00:00Z' } },
      { row: { angler_email: `early${DOMAIN}`, deposit_paid_at: '2025-12-30T12:00:00Z' } },
      { row: { angler_email: `unpaid${DOMAIN}` } },
    ])
    removeInquiries = inquiries.remove
    for (const local of ['crew.member', 'late', 'early', 'unpaid', 'stranger']) await signUp(local, 'crew words', 'season_one_crew')

    const flags = Object.fromEntries((await listSignups()).filter(s => s.email.endsWith(DOMAIN)).map(s => [s.email.replace(DOMAIN, ''), s.seasonOneBooking]))
    expect(flags).toEqual({ 'crew.member': true, late: false, early: false, unpaid: false, stranger: false })
  })
})
