'use client'

import { useState } from 'react'
import { generateReplyDraft, sendReply } from '@/actions/reply'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import type { SmsOption } from '@/lib/reply-options'

type Channel = 'email' | 'sms'

interface Props {
  inquiryId: string
  sms:       SmsOption
}

/**
 * A reply to the client (FA-A.24, approved by tj 16 Dec, answers of 21 Dec): a hint → Generate draft →
 * edit → Send by e-mail (default) or SMS. A draft belongs to the channel it was generated for; the
 * buttons stay disabled while a request runs, and an error keeps the draft.
 */
export function Composer({ inquiryId, sms }: Props) {
  const [hint, setHint] = useState('')
  const [channel, setChannel] = useState<Channel>('email')
  const [draft, setDraft] = useState<{ id: string; channel: Channel } | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'draft' | 'send' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function generate() {
    setError(null); setBusy('draft')
    try {
      const result = await generateReplyDraft({ inquiryId, channel, hint }).catch(() => null)
      if (result == null) setError('The draft could not be written. Please try again.')
      else if (result.ok) { setDraft({ id: result.draftId, channel }); setText(result.text) }
      else setError(result.message)
    } finally {
      setBusy(null)
    }
  }

  async function send() {
    if (draft == null) return
    setError(null); setBusy('send')
    try {
      const result = await sendReply({ inquiryId, channel: draft.channel, draftId: draft.id, body: text }).catch(() => null)
      if (result == null) setError('It is not known whether this was sent. Reload the page before sending again.')
      else if (result.ok) { setDraft(null); setText(''); setHint('') }
      else {
        setError(result.message)
        if (result.draftId != null) setDraft({ id: result.draftId, channel: draft.channel })
      }
    } finally {
      setBusy(null)
    }
  }

  const working = busy != null
  const stale = draft != null && draft.channel !== channel
  return (
    <section aria-label="Reply" className="mt-8">
      <h2 className="mb-2 text-foreground text-lg font-bold f-display">Reply</h2>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1">
          <span className={SMALL_LABEL}>Hint</span>
          <input className={INPUT} value={hint} maxLength={500} disabled={working} onChange={e => setHint(e.target.value)}
            placeholder="give the price for 2 people, ask about dates" />
        </label>
        <Button onClick={() => void generate()} disabled={working}>{busy === 'draft' ? 'Writing…' : 'Generate draft'}</Button>
      </div>

      <label className="mt-3 block">
        <span className={SMALL_LABEL}>Draft</span>
        <textarea className={`${INPUT} min-h-40`} value={text} disabled={working || draft == null} onChange={e => setText(e.target.value)} />
      </label>

      <fieldset className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm f-body text-primary" disabled={working}>
        <legend className="sr-only">Send by</legend>
        <span className="text-primary/60">Send:</span>
        <label className="flex items-center gap-1.5">
          <input type="radio" name="reply-channel" checked={channel === 'email'} onChange={() => setChannel('email')} /> e-mail
        </label>
        <label className={`flex items-center gap-1.5 ${sms.ok ? '' : 'opacity-50'}`}>
          <input type="radio" name="reply-channel" checked={channel === 'sms'} disabled={!sms.ok} onChange={() => setChannel('sms')} /> SMS (USA/Canada only)
        </label>
        <Button tone="primary" onClick={() => void send()} disabled={working || draft == null || stale || text.trim() === ''}>
          {busy === 'send' ? 'Sending…' : 'Send'}
        </Button>
      </fieldset>
      {!sms.ok && <p className="mt-1 text-xs f-body text-foreground/45">{sms.text}</p>}
      {stale && <p className="mt-1 text-xs f-body text-foreground/45">The draft was written for {draft.channel === 'sms' ? 'SMS' : 'e-mail'}. Generate it again to send by {channel === 'sms' ? 'SMS' : 'e-mail'}.</p>}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
