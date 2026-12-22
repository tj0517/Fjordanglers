'use client'

import { handOver } from '@/actions/inquiries'
import { ErrorText } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** The tick that contacts were exchanged. `done`: who and when; it cannot be undone. */
export function HandedOver({ inquiryId, done }: { inquiryId: string; done: string | null }) {
  const { run, error, pending } = useSave()
  return (
    <div className="text-sm f-body text-foreground">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={done != null || pending} disabled={done != null || pending} onChange={() => run(() => handOver({ inquiryId }), () => {})} className="size-4 accent-primary" />
        Handed over
      </label>
      {done != null && <p className="mt-0.5 pl-6 text-xs text-foreground/55 break-words">{done}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
