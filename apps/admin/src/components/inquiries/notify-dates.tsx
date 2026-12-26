'use client'

import { notifyGuideOfDates } from '@/actions/care'
import { Button, ErrorText } from '@/components/ui/controls'
import { NOT_NOTIFIED } from '@/lib/offer-notice'
import { useSave } from '@/lib/use-save'

/** After "Change dates" (FA-A.38): nothing goes to the guide without a click. `reason` stands in place of "Notify". */
export function NotifyDates({ inquiryId, reason, onClose }: { inquiryId: string; reason: string | null; onClose: () => void }) {
  const { run, error, pending } = useSave()
  const question = 'Notify the guide about the new dates?'
  return (
    <div role="group" aria-label={question}>
      <p className="mb-2">{question}</p>
      <div className="flex flex-wrap items-center gap-2">
        {reason != null ? <span className="text-muted">{reason}</span> : (
          <Button tone="primary" disabled={pending}
            onClick={() => run(() => notifyGuideOfDates({ inquiryId }).catch(() => NOT_NOTIFIED), (r) => { if (r.ok) onClose() })}>Notify</Button>
        )}
        <Button disabled={pending} onClick={onClose}>Not now</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
