'use client'

import { useState } from 'react'
import { confirmDates, markDone } from '@/actions/care'
import type { CareContact, TripDates } from '@fa/core/inquiries/care'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** The panel's input, as wide as a date. */
const FIELD = INPUT.replace('w-full', 'w-auto')

/** "Potwierdź daty wyjazdu": two dates prefilled with the client's, confirmed once. */
export function ConfirmDates({ inquiryId, prefill }: { inquiryId: string; prefill: TripDates | null }) {
  const [start, setStart] = useState(prefill?.start ?? '')
  const [end, setEnd] = useState(prefill?.end ?? '')
  const { run, error, pending } = useSave()
  return (
    <form className="lg:shrink-0" onSubmit={(e) => { e.preventDefault(); run(() => confirmDates({ inquiryId, start, end }), () => {}) }}>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" required aria-label="Początek" value={start} max={end || undefined} disabled={pending} onChange={e => setStart(e.target.value)} className={FIELD} />
        <input type="date" required aria-label="Koniec" value={end} min={start || undefined} disabled={pending} onChange={e => setEnd(e.target.value)} className={FIELD} />
        <Button tone="plain" type="submit" disabled={pending || start === '' || end === ''}>{pending ? 'Saving…' : 'Potwierdź'}</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

/** "Zrobione": records who and when; cannot be undone. */
export function MarkDone({ inquiryId, contact }: { inquiryId: string; contact: CareContact }) {
  const { run, error, pending } = useSave()
  return (
    <div>
      <Button tone="plain" disabled={pending} onClick={() => run(() => markDone({ inquiryId, contact }), () => {})}>{pending ? 'Saving…' : 'Zrobione'}</Button>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
