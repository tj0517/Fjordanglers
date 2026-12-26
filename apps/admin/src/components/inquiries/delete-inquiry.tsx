'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { DeleteCheck } from '@fa/core/inquiries/delete-inquiry'
import { removeInquiry } from '@/actions/delete-inquiry'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
const messages = (n: number) => `${n} ${n === 1 ? 'message' : 'messages'}`

/** At the bottom of the card, for the owner only (FA-A.38). A paid inquiry says why it stays instead. */
export function DeleteInquiry({ inquiryId, check, back }: { inquiryId: string; check: Omit<DeleteCheck, 'linkId'>; back: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const { run, error, pending } = useSave()
  const { name: client, paid, keepsImport, groups } = check

  return (
    <section aria-label="Delete inquiry" className="mt-10 border-t border-line pt-4 text-[13.5px] text-primary">
      {paid && <p className="text-muted">This inquiry can’t be deleted, because the client has paid.</p>}
      {!paid && !open && <Button tone="danger" size="sm" onClick={() => setOpen(true)}>Delete inquiry</Button>}
      {!paid && open && (
        <form aria-label="Delete inquiry" className="max-w-[560px]" onSubmit={(e) => {
          e.preventDefault()
          run(() => removeInquiry({ inquiryId, name }), (r) => { if (r.ok) router.push(back) })
        }}>
          <p>This deletes the inquiry for good, with the conversation and the files. It can’t be undone.</p>
          {keepsImport
            ? <p className="mt-2">This client has another inquiry, so the imported conversation stays with that one.</p>
            : <p className="mt-2">The client’s imported conversation, if there is one, goes too, so the AI can’t use it any more.</p>}
          {!keepsImport && groups.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {groups.map((group, i) => (
                <li key={i} className="break-words">
                  {group.messages > 0
                    ? `From the group “${group.title}” only ${messages(group.messages)} signed “${client}” will go.`
                    : `In the group “${group.title}” no message is signed “${client}”, so nothing will be deleted from it.`}
                </li>
              ))}
            </ul>
          )}
          <label className="mt-3 block">
            <span className={SMALL_LABEL}>Type the client’s name: {client}</span>
            <input className={INPUT} value={name} autoComplete="off" disabled={pending} onChange={e => setName(e.target.value)} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button tone="danger" size="sm" type="submit" disabled={pending || !sameName(name, client)}>{pending ? 'Deleting…' : 'Delete for good'}</Button>
            <Button size="sm" disabled={pending} onClick={() => { setOpen(false); setName('') }}>Cancel</Button>
          </div>
          <ErrorText>{error}</ErrorText>
        </form>
      )}
    </section>
  )
}
