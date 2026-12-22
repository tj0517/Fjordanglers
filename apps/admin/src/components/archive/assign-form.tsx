'use client'

import { useId, useState } from 'react'
import { assign, skip } from '@/actions/archive'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { counted } from '@/lib/archive-text'
import type { useSave } from '@/lib/use-save'

export interface PersonChoice { kind: 'guide' | 'client'; id: string; name: string; email: string | null }

export interface AssignProps { conversationId: string; messages: number; people: PersonChoice[]; canSkip: boolean }

const SHOWN = 8

/** A guide, a client, or skip. E-mails copied from inquiries cannot be skipped: no file brings them back. */
export function AssignForm({ conversationId, messages, people, canSkip, save: { run, error, pending }, onClose }: AssignProps & {
  save: ReturnType<typeof useSave>; onClose: () => void
}) {
  const [mode, setMode] = useState<'choose' | 'skip'>('choose')
  const [query, setQuery] = useState('')
  const field = useId()

  if (mode === 'skip') {
    return (
      <div className="w-full">
        <p className="text-[13.5px] text-primary">
          Skip this conversation? {messages === 0 ? 'Its text' : counted(messages, 'message')} will be deleted for good. Only uploading the file again brings it back.
        </p>
        <div className="mt-2 flex gap-2">
          <Button tone="primary" disabled={pending} onClick={() => run(() => skip({ conversationId }), onClose)}>Skip and delete</Button>
          <Button disabled={pending} onClick={() => setMode('choose')}>Cancel</Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    )
  }

  const q = query.trim().toLowerCase()
  const found = people.filter(p => p.name.toLowerCase().includes(q) || (p.email?.includes(q) ?? false))
  return (
    <div className="w-full">
      <label htmlFor={field} className="sr-only">Guide or client</label>
      <input id={field} type="search" autoFocus placeholder="Guide or client" className={INPUT} value={query} disabled={pending} onChange={e => setQuery(e.target.value)} />
      <ul className="mt-1">
        {found.slice(0, SHOWN).map(p => (
          <li key={p.id}>
            <button
              type="button" disabled={pending} className="min-h-11 w-full cursor-pointer rounded-control px-3 py-1.5 text-left text-[13.5px] text-primary hover:bg-wash disabled:opacity-50 lg:min-h-8"
              onClick={() => run(() => assign({ conversationId, person: { kind: p.kind, id: p.id } }), onClose)}
            >
              {p.name} <span className="text-muted">· {p.kind}{p.email != null && ` · ${p.email}`}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="px-3 py-1.5 text-[13.5px] text-muted">Nobody by this name.</p>}
      {found.length > SHOWN && <p className="px-3 py-1 text-xs text-muted">{found.length - SHOWN} more: type a name.</p>}
      <div className="mt-2 flex gap-2">
        {canSkip && <Button disabled={pending} onClick={() => setMode('skip')}>Skip…</Button>}
        <Button disabled={pending} onClick={onClose}>Cancel</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
