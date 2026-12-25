'use client'

import { useState } from 'react'
import { addInquiryEmail } from '@/actions/conversations'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** A card without an e-mail (FA-A.37): says so where a reply by e-mail would be written, with a place to add one. */
export function AddEmail({ inquiryId }: { inquiryId: string }) {
  const [email, setEmail] = useState('')
  const { run, error, pending } = useSave()
  return (
    <form className="flex flex-col gap-2" onSubmit={e => { e.preventDefault(); run(() => addInquiryEmail({ inquiryId, email }), () => {}) }}>
      <p className="font-semibold">No e-mail yet</p>
      <div className="flex gap-2">
        <input type="email" required maxLength={200} aria-label="Client's e-mail" placeholder="Client's e-mail" className={INPUT} value={email} disabled={pending} onChange={e => setEmail(e.target.value)} />
        <Button type="submit" disabled={pending || email.trim() === ''}>{pending ? 'Saving…' : 'Add e-mail'}</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
