/**
 * Behind the link in the confirmation mail (FA-7.20). Opening it changes nothing: mail scanners open
 * links on their own, so the address is confirmed by the button. The address carries a token, so the
 * route is on THIRD_PARTY_FREE_ROUTES.
 *
 * A link keeps its 7 days when the page is switched off meanwhile (tj 2026-12-22); while it is off,
 * any other token gets the 404 it always got.
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { signupStateOf } from '@fa/db/newsletter'
import { getSeasonPage, getSeasonPageTexts } from '@fa/db/season-page'
import { SignupMessage } from '@/components/season-page/season-page-view'
import s from '@/components/season-page/season-page.module.css'
import { confirmNewsletterSignup } from '@/actions/newsletter'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Confirm your email', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function ConfirmSignupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const [{ state, current, list }, live] = await Promise.all([signupStateOf(token), getSeasonPage()])
  const texts = live ?? (current ? await getSeasonPageTexts() : null)
  if (texts == null) notFound()

  if (state === 'confirmed') return <SignupMessage state={state} list={list} texts={texts} heading={texts.confirmedHeading} text={texts.confirmedText} />
  if (state === 'invalid') return <SignupMessage state={state} list={list} texts={texts} heading={texts.expiredHeading} text={texts.expiredText} />
  return (
    <SignupMessage state={state} list={list} texts={texts} heading={texts.confirmHeading} text={texts.confirmText}>
      <form action={confirmNewsletterSignup.bind(null, token)} style={{ display: 'block' }}>
        <button type="submit" className={`${s.btn} b3d`}>{texts.confirmButton}</button>
      </form>
    </SignupMessage>
  )
}
