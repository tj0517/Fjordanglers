'use client'

import { noFollowUp } from '@/actions/inquiries'
import { Button, ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** Closes the last follow-up of a client who went silent without sending it (FA-A.47). */
export function NoFollowUp({ inquiryId }: { inquiryId: string }) {
  const { run, error, pending } = useSave()
  return (
    <div className="flex flex-col gap-1.5 lg:items-end">
      <Button disabled={pending} onClick={() => run(() => noFollowUp({ inquiryId }), () => {})}>{pending ? 'Saving…' : 'No follow-up'}</Button>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
