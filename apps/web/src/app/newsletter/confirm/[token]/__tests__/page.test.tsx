/**
 * FA-7.20 — the page behind the link in the confirmation mail, with sign-ups in the local database.
 * A link keeps its 7 days when the page is switched off meanwhile (tj 2026-12-22); while the page is
 * off, any other token is the 404 it always was, and /2027 itself stays a 404.
 *
 * Whether the page is on is the one stand-in (`getSeasonPage`): the real switch is covered in
 * packages/db/src/season-page-access.test.ts, the only file that flips it, so tests running side by
 * side never see each other's page. The texts behind a valid link are read for real.
 */
import { createHash, randomBytes } from 'node:crypto'
import type { ReactElement } from 'react'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { requestSignup } from '@fa/db/newsletter'
import { createServiceClient } from '@fa/db/server'

const live = vi.hoisted(() => ({ page: vi.fn(), consent: vi.fn() }))
vi.mock('@fa/db/season-page', async original => ({ ...(await original<typeof import('@fa/db/season-page')>()), getSeasonPage: live.page }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/server', async original => ({ ...(await original<typeof import('next/server')>()), after: (work: () => unknown) => work() }))
vi.mock('@/lib/newsletter/consent', () => ({ recordConsent: live.consent }))

import { confirmNewsletterSignup } from '@/actions/newsletter'
import SeasonPage from '@/app/2027/page'
import ConfirmSignupPage from '../page'

const DOMAIN = '@fa720-confirm.test'
const db = createServiceClient()
const TEXTS = { confirmHeading: 'Is this you?', confirmedHeading: 'You are on the list', expiredHeading: 'This link no longer works' }

type Shown = ReactElement<{ heading: string }>
const open = (token: string) => ConfirmSignupPage({ params: Promise.resolve({ token }) }) as Promise<Shown>
const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }
const signUp = (local: string) => requestSignup({ email: `${local}${DOMAIN}`, list: 'news', consentText: 'words', sourcePath: '/2027' })
const confirmedAt = async (local: string) => (await db.from('newsletter_signups').select('confirmed_at').eq('email', `${local}${DOMAIN}`).single()).data?.confirmed_at ?? null
const expire = async (local: string, interval: number) =>
  db.from('newsletter_signups').update({ token_expires_at: new Date(Date.now() - interval).toISOString() }).eq('email', `${local}${DOMAIN}`)

/** The page as it is on: its real texts. */
const visible = async () => {
  const { getSeasonPageTexts } = await vi.importActual<typeof import('@fa/db/season-page')>('@fa/db/season-page')
  return getSeasonPageTexts()
}

beforeEach(async () => {
  live.page.mockReset()
  live.consent.mockReset()
  await db.from('newsletter_signups').delete().like('email', `%${DOMAIN}`)
})
afterAll(async () => { await db.from('newsletter_signups').delete().like('email', `%${DOMAIN}`) })

describe('the confirmation link while the page is off', () => {
  it('a link from a sign-up made while the page was on: the same page, the button, then "you are on the list"; /2027 stays a 404', async () => {
    live.page.mockImplementation(visible)
    const token = await signUp('switched')

    live.page.mockResolvedValue(null)
    await expect(SeasonPage()).rejects.toMatchObject(NOT_FOUND)
    expect((await open(token)).props.heading).toBe(TEXTS.confirmHeading)
    expect(await confirmedAt('switched')).toBeNull()

    await confirmNewsletterSignup(token)
    expect(await confirmedAt('switched')).not.toBeNull()
    expect(live.consent).toHaveBeenCalledExactlyOnceWith(`switched${DOMAIN}`)
    expect((await open(token)).props.heading).toBe(TEXTS.confirmedHeading)
    await expect(SeasonPage()).rejects.toMatchObject(NOT_FOUND)
  })

  it('RED: an expired, unknown or malformed link is a 404 and confirms nothing', async () => {
    live.page.mockResolvedValue(null)
    const token = await signUp('expired')
    await expire('expired', 1000)

    for (const other of [token, randomBytes(32).toString('base64url'), 'short', createHash('sha256').update(token).digest('hex')]) {
      await expect(open(other)).rejects.toMatchObject(NOT_FOUND)
      await confirmNewsletterSignup(other)
    }
    expect(await confirmedAt('expired')).toBeNull()
    expect(live.consent).not.toHaveBeenCalled()
  })

  it('RED: a confirmed link past its 7 days is a 404 while the page is off', async () => {
    live.page.mockResolvedValue(null)
    const token = await signUp('old')
    await confirmNewsletterSignup(token)
    await expire('old', 86_400_000)
    await expect(open(token)).rejects.toMatchObject(NOT_FOUND)
  })
})

describe('the confirmation link while the page is on: as before', () => {
  it('an expired or unknown link says the link no longer works and confirms nothing', async () => {
    live.page.mockImplementation(visible)
    const token = await signUp('on-expired')
    await expire('on-expired', 1000)

    expect((await open(token)).props.heading).toBe(TEXTS.expiredHeading)
    expect((await open(randomBytes(32).toString('base64url'))).props.heading).toBe(TEXTS.expiredHeading)
    await confirmNewsletterSignup(token)
    expect(await confirmedAt('on-expired')).toBeNull()
  })

  it('a valid link: the button, then "you are on the list"', async () => {
    live.page.mockImplementation(visible)
    const token = await signUp('on-valid')
    expect((await open(token)).props.heading).toBe(TEXTS.confirmHeading)
    await confirmNewsletterSignup(token)
    expect((await open(token)).props.heading).toBe(TEXTS.confirmedHeading)
  })
})
