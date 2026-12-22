/**
 * The newsletter in the inquiry forms (FA-7.21, tj 2026-12-22): one row above the send button, unticked
 * and never required, and the line the thank-you adds when it was ticked. The line is the same whoever
 * asks, so it never tells whether an address is already on the list.
 */

import { INQUIRY_NEWSLETTER_CONSENT } from '@fa/db/shared/newsletter'
import css from './fields.module.css'

export function NewsletterCheck({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className={css.checkRow}>
      <input type="checkbox" name="newsletter" className={css.check} checked={checked} onChange={event => onChange(event.target.checked)} />
      <span>
        {INQUIRY_NEWSLETTER_CONSENT}{' '}
        <a href="/legal/privacy-policy" target="_blank" rel="noopener" className="underline">Privacy policy</a>
      </span>
    </label>
  )
}

export function NewsletterNextStep() {
  return <>One more thing: if you are not on our list yet, open the email we sent you to confirm the newsletter.</>
}
