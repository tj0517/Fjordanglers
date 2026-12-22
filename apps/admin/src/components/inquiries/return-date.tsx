'use client'

import { useState } from 'react'
import { changeReturnDate } from '@/actions/inquiries'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

interface Props { inquiryId: string; until: string; text: string; clientWrote: boolean; today: string }

/** The date of a postponed inquiry, changed in place; the inquiry stays Postponed. */
export function ReturnDate({ inquiryId, until, text, clientWrote, today }: Props) {
  const [date, setDate] = useState<string | null>(null)
  const { run, error, setError, pending } = useSave()
  return (
    <div className="text-[13.5px] text-primary">
      {date == null ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:justify-end">
          <span>returns {text}{clientWrote && <> · <span className="font-semibold">client wrote</span></>}</span>
          <Button onClick={() => setDate(until)}>Change</Button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); run(() => changeReturnDate({ inquiryId, from: until, to: date }), result => { if (result.ok || result.reason === 'stale') setDate(null) }) }}>
          <input type="date" required aria-label="Return date" min={today} value={date} disabled={pending} onChange={e => setDate(e.target.value)} className={INPUT} />
          <div className="mt-2 flex gap-2 lg:justify-end">
            <Button tone="primary" type="submit" disabled={pending || date === until}>{pending ? 'Saving…' : 'Save'}</Button>
            <Button disabled={pending} onClick={() => { setError(null); setDate(null) }}>Cancel</Button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
