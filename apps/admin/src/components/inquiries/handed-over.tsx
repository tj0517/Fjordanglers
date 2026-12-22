'use client'

import { handOver } from '@/actions/inquiries'
import { ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** The tick that contacts were exchanged. `done`: who and when; it cannot be undone. */
export function HandedOver({ inquiryId, done }: { inquiryId: string; done: string | null }) {
  const { run, error, pending } = useSave()
  return (
    <div className="text-[13.5px] text-primary lg:text-right">
      <label className="flex min-h-11 items-center gap-2 lg:min-h-0 lg:justify-end">
        <input type="checkbox" checked={done != null || pending} disabled={done != null || pending} onChange={() => run(() => handOver({ inquiryId }), () => {})} className="size-4 accent-primary" />
        Handed over
      </label>
      {done != null && <p className="break-words text-[12.5px] text-muted">{done}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
