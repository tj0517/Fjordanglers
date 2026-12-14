'use client'

import { useState, useTransition } from 'react'
import { takeOverCloserThread } from '@/actions/closer'
import type { TakeoverMode } from '@/lib/closer-sms/store'

export function TakeoverButtons({ inquiryId }: { inquiryId: string }) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const run = (mode: TakeoverMode) => start(async () => {
    setError(null)
    const r = await takeOverCloserThread(inquiryId, mode)
    if (!r.success) setError(r.error)
  })

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button
          type="button" disabled={pending} onClick={() => run('take_over')}
          className="text-xs f-body px-3 py-1.5 rounded-md bg-[#0A2E4D] text-white disabled:opacity-50"
        >
          Take over
        </button>
        <button
          type="button" disabled={pending} onClick={() => run('stop')}
          className="text-xs f-body px-3 py-1.5 rounded-md border text-foreground disabled:opacity-50"
        >
          Stop bot here
        </button>
      </div>
      {error != null && <p className="text-[11px] f-body text-red-600">{error}</p>}
    </div>
  )
}
