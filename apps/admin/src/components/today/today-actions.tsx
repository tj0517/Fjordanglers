'use client'

import { offerIsReady, offerWasSent } from '@/actions/offer-request'
import { Button, ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

interface Props { inquiryId: string; requestId: string }

/** "Offer ready": only with a file uploaded after the order; the server refuses it too. */
export function OfferReady({ hasFile, ...ref }: Props & { hasFile: boolean }) {
  const { run, error, pending } = useSave()
  return (
    <div>
      <Button tone="primary" disabled={pending || !hasFile} onClick={() => run(() => offerIsReady(ref), () => {})}>{pending ? 'Saving…' : 'Offer ready'}</Button>
      {!hasFile && <p className="mt-1.5 text-[12.5px] text-muted">Upload the offer first</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

/** "Mark as sent": the offer went out another way than a reply from the card. */
export function MarkAsSent(ref: Props) {
  const { run, error, pending } = useSave()
  return (
    <div>
      <Button disabled={pending} onClick={() => run(() => offerWasSent(ref), () => {})}>{pending ? 'Saving…' : 'Mark as sent'}</Button>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
