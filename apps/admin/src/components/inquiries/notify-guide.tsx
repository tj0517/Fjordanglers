'use client'

import { useState, type ReactNode } from 'react'
import { notifyGuideOfOffer } from '@/actions/client-offer'
import { Button, ErrorText } from '@/components/ui/controls'
import { momentText } from '@/lib/inquiry-list'
import { NOT_NOTIFIED, type NoticeView } from '@/lib/offer-notice'
import { useSave } from '@/lib/use-save'

/**
 * Next to "Confirm" (FA-M.24, agreed with tj 25 Dec): tells the guide that the offer is ready, or copies
 * the address of the client's card to pass on by hand. Nothing goes out without a click, and copying is
 * not notifying.
 */
export function NotifyGuide({ inquiryId, notice, now, children }: { inquiryId: string; notice: NoticeView; now: number; children: ReactNode }) {
  const { run, error, setError, pending } = useSave()
  const [copied, setCopied] = useState(false)
  const { reason, link, last } = notice

  function copy(address: string) {
    setError(null)
    void navigator.clipboard.writeText(address).then(() => setCopied(true), () => setError('Copy failed. Please try again.'))
  }

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        {children}
        <Button disabled={pending || reason != null}
          onClick={() => run(() => notifyGuideOfOffer({ inquiryId }).catch(() => NOT_NOTIFIED), () => {})}>Notify guide</Button>
        {reason != null && <span className="text-muted">{reason}</span>}
        {link != null && <Button onClick={() => copy(link)}>{copied ? 'Copied' : 'Copy link'}</Button>}
        {last != null && (
          <span className="text-muted sm:ml-auto">Last notified {momentText(last.at, now)} by {last.by ?? 'a deleted account'}</span>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </>
  )
}
