'use client'

import { startTransition, useRef, useState } from 'react'
import { OFFER_CHANGED_TEXT } from '@fa/db/shared/client-offer'
import { generateReplyDraft, sendReply } from '@/actions/reply'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'
import type { SmsOption } from '@/lib/reply-options'
import { AddEmail } from './add-email'
import { ReplyFiles, useReplyFiles, type AttachableOffer } from './reply-files'

type Channel = 'email' | 'sms'

interface Props {
  inquiryId: string
  sms:       SmsOption
  /** False: there is no address to write to yet (FA-A.37). */
  hasEmail:  boolean
  /** The client's current offer file, when the marker is on (FA-A.35). */
  offer:     AttachableOffer | null
  /** The ready after-trip message to start from (FA-A.38). */
  afterTrip: string | null
}

type Channelled = { id: string; channel: Channel }

/**
 * A reply to the client: typed at once (FA-A.38), or a hint → Generate draft → edit (FA-A.24), then Send
 * by e-mail (default) or SMS. A generated draft belongs to the channel it was generated for, own words go
 * by either; emptying the box lets go of the draft or of the ready after-trip message. The buttons stay
 * disabled while a request runs, and an error keeps the text and the attached files; only an offer that
 * changed since it was attached is taken off, to be attached again (FA-A.35).
 */
export function Composer({ inquiryId, sms, hasEmail, offer, afterTrip }: Props) {
  const [hint, setHint] = useState('')
  const [channel, setChannel] = useState<Channel>('email')
  const [draft, setDraft] = useState<Channelled | null>(null)
  const [text, setText] = useState(afterTrip ?? '')
  const [ready, setReady] = useState(afterTrip != null)
  const [asking, setAsking] = useState(false)
  /** The id own words are sent under: the same for every click, so they go out once. */
  const written = useRef<Channelled | null>(null)
  const [busy, setBusy] = useState<'draft' | 'send' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const files = useReplyFiles(inquiryId)

  function edit(value: string) {
    setText(value)
    if (value.trim() !== '') return
    setDraft(null); setReady(false); setAsking(false); written.current = null
  }

  async function generate() {
    setAsking(false); setError(null); setBusy('draft')
    try {
      const result = await generateReplyDraft({ inquiryId, channel, hint }).catch(() => null)
      if (result == null) setError('The draft could not be written. Please try again.')
      else if (result.ok) { setDraft({ id: result.draftId, channel }); setText(result.text); setReady(false); written.current = null }
      else setError(result.message)
    } finally {
      setBusy(null)
    }
  }

  function send() {
    if (draft == null && written.current?.channel !== channel) written.current = { id: crypto.randomUUID(), channel }
    const reply = draft ?? written.current
    if (reply == null) return
    setAsking(false); setError(null); setBusy('send')
    startTransition(async () => {
      const result = await sendReply({
        inquiryId, channel: reply.channel, draftId: reply.id, body: text, ...files.toSend,
        ...(draft == null ? { written: true } : {}), ...(ready ? { afterTrip: true } : {}),
      }).catch(() => null)
      // Together with the refreshed card: "Attach offer" must not offer the file that was just refused.
      startTransition(() => {
        setBusy(null)
        if (result == null) setError('It is not known whether this was sent. Reload the page before sending again.')
        else if (result.ok) { edit(''); setHint(''); files.clear() }
        else {
          setError(result.message)
          if (result.message === OFFER_CHANGED_TEXT) files.detachOffer()
          // The text was kept under a new id: the next click sends that one.
          if (result.draftId != null) {
            const kept = { id: result.draftId, channel: reply.channel }
            if (draft != null) setDraft(kept)
            else written.current = kept
          }
        }
      })
    })
  }

  const working = busy != null
  const nowhere = channel === 'email' && !hasEmail
  const stale = draft != null && draft.channel !== channel
  const misplaced = files.count > 0 && channel !== 'email'
  return (
    <section aria-label="Reply" className={`${CARD} flex flex-col gap-3.5 p-4`}>
      <h2 className={SECTION_TITLE}>Reply</h2>
      <div className="flex flex-wrap items-end gap-2 lg:flex-nowrap">
        <label className="block w-full min-w-0 lg:flex-1">
          <span className={SMALL_LABEL}>Hint</span>
          <input className={INPUT} value={hint} maxLength={500} disabled={working} onChange={e => setHint(e.target.value)}
            placeholder="give the price for 2 people, ask about dates" />
        </label>
        <Button onClick={() => { if (text.trim() === '') void generate(); else setAsking(true) }} disabled={working || nowhere}>{busy === 'draft' ? 'Writing…' : 'Generate draft'}</Button>
      </div>
      {asking && (
        <div role="alertdialog" aria-label="Replace your text?" className="text-[13.5px] text-primary">
          <p>The draft will replace the text you have now.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void generate()}>Replace it</Button>
            <Button size="sm" onClick={() => setAsking(false)}>Keep my text</Button>
          </div>
        </div>
      )}

      <label className="block">
        <span className={SMALL_LABEL}>Message</span>
        <textarea className={`${INPUT} block min-h-[200px] lg:min-h-[200px]`} value={text} disabled={working} onChange={e => edit(e.target.value)} />
      </label>

      <ReplyFiles reply={files} offer={offer} byEmail={channel === 'email'} disabled={working} />

      <fieldset className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2" disabled={working}>
        <legend className="sr-only">Send by</legend>
        <div className="flex flex-wrap items-center gap-x-4">
          <span className="text-[13.5px] text-muted">Send:</span>
          <label className="flex min-h-11 items-center gap-2 lg:min-h-0">
            <input type="radio" name="reply-channel" className="accent-primary" checked={channel === 'email'} onChange={() => setChannel('email')} /> e-mail
          </label>
          <label className={`flex min-h-11 items-center gap-2 lg:min-h-0 ${sms.ok ? '' : 'opacity-50'}`}>
            <input type="radio" name="reply-channel" className="accent-primary" checked={channel === 'sms'} disabled={!sms.ok} onChange={() => setChannel('sms')} /> SMS (USA/Canada only)
          </label>
        </div>
        <Button tone="accent" onClick={send} disabled={working || stale || nowhere || misplaced || files.uploading || text.trim() === ''}>
          {busy === 'send' ? 'Sending…' : 'Send'}
        </Button>
      </fieldset>
      {nowhere && <AddEmail inquiryId={inquiryId} />}
      {!sms.ok && <p className="text-[12.5px] text-muted">{sms.text}</p>}
      {stale && <p className="text-[12.5px] text-muted">The draft was written for {draft.channel === 'sms' ? 'SMS' : 'e-mail'}. Generate it again to send by {channel === 'sms' ? 'SMS' : 'e-mail'}.</p>}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
