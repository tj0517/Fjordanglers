'use client'

import { useId, useState } from 'react'
import { assign, skip } from '@/actions/archive'
import { Button, ErrorText, INPUT } from '@/components/guides/ui'
import { counted } from '@/lib/archive-text'
import { useSave } from '@/lib/use-save'

export interface PersonChoice { kind: 'guide' | 'client'; id: string; name: string; email: string | null }

const SHOWN = 8

interface AssignProps { conversationId: string; messages: number; people: PersonChoice[]; canSkip: boolean; label?: string }

/** "Assign to…": a guide, a client, or skip (not for e-mails copied from inquiries). `label` is "Change" where somebody is assigned already. */
export function AssignControl({ label = 'Assign to…', ...props }: AssignProps) {
  const [open, setOpen] = useState(false)
  const save = useSave()
  if (open) return <AssignForm {...props} save={save} onClose={() => setOpen(false)} />
  return <><Button onClick={() => setOpen(true)}>{label}</Button><ErrorText>{save.error}</ErrorText></>
}

export function AssignForm({ conversationId, messages, people, canSkip, save: { run, error, pending }, onClose }: Omit<AssignProps, 'label'> & {
  save: ReturnType<typeof useSave>; onClose: () => void
}) {
  const [mode, setMode] = useState<'choose' | 'skip'>('choose')
  const [query, setQuery] = useState('')
  const field = useId()

  if (mode === 'skip') {
    return (
      <div className="w-full">
        <p className="text-sm f-body text-primary">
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
              type="button" disabled={pending} className="w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-sm f-body text-primary hover:bg-primary/4 disabled:opacity-50"
              onClick={() => run(() => assign({ conversationId, person: { kind: p.kind, id: p.id } }), onClose)}
            >
              {p.name} <span className="text-foreground/45">· {p.kind}{p.email != null && ` · ${p.email}`}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="px-3 py-1.5 text-sm f-body text-foreground/45">Nobody by this name.</p>}
      {found.length > SHOWN && <p className="px-3 py-1 text-xs f-body text-foreground/45">{found.length - SHOWN} more: type a name.</p>}
      <div className="mt-2 flex gap-2">
        {canSkip && <Button disabled={pending} onClick={() => setMode('skip')}>Skip…</Button>}
        <Button disabled={pending} onClick={onClose}>Cancel</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
