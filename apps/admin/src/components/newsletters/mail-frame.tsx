'use client'

import { useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import { Button, CARD } from '@/components/ui/controls'

/** The mail as it goes out, at the width of a computer or a phone. Only shown: no scripts, no links out. */
export function MailFrame({ subject, inboxText, html }: { subject: string; inboxText: string; html: string | null }) {
  const [view, setView] = useState<'computer' | 'phone'>('computer')
  const choice = (value: typeof view, label: string, Icon: typeof Monitor) => (
    <Button size="sm" tone={view === value ? 'pressed' : 'plain'} aria-pressed={view === value} onClick={() => setView(value)}><Icon size={14} aria-hidden />{label}</Button>
  )
  return (
    <>
      <div className="flex items-center gap-2">{choice('computer', 'Computer', Monitor)}{choice('phone', 'Phone', Smartphone)}</div>
      <div className={`mt-3 overflow-hidden ${CARD}`}>
        <p className="break-words border-b border-line px-4 py-3 text-sm font-semibold text-primary">
          <span className="block text-[12.5px] font-normal text-muted">Tymon from FjordAnglers</span>
          {subject} <span className="font-normal text-muted">{inboxText}</span>
        </p>
        <div className="bg-wash">
          {html == null
            ? <p className="px-4 py-12 text-center text-[13.5px] text-muted">Loading the preview…</p>
            : <iframe title="Newsletter preview" sandbox="" srcDoc={html} className={`mx-auto block h-[820px] bg-surface ${view === 'phone' ? 'w-[375px] max-w-full border-x border-line' : 'w-full'}`} />}
        </div>
      </div>
    </>
  )
}
