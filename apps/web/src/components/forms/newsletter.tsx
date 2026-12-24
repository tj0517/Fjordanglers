/**
 * The newsletter in the inquiry forms (FA-7.21, tj 2026-12-22): one row above the send button, unticked
 * and never required. The tick is the whole sign-up: no confirmation mail follows (FA-7.23).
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
