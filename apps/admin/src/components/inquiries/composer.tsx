'use client'

import { startTransition, useRef, useState } from 'react'
import type { PhoneSmsOption } from '@fa/core/channels/phone-sms'
import type { Due, FollowUpStep } from '@fa/core/inquiries/follow-up'
import { OFFER_CHANGED_TEXT } from '@fa/db/shared/client-offer'
import { generateReplyDraft, sendReply } from '@/actions/reply'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'
import type { SmsOption } from '@/lib/reply-options'
import { smsAddress } from '@/lib/sms-address'
import { AddEmail } from './add-email'
import { ReplyFiles, useReplyFiles, type AttachableOffer } from './reply-files'

type Channel = 'email' | 'sms'
/** How it goes out: an SMS by Twilio, or from the person's own phone (FA-A.46). */
type Way = 'email' | 'sms' | 'phone'
const CHANNEL: Record<Way, Channel> = { email: 'email', sms: 'sms', phone: 'sms' }

interface Props {
  inquiryId: string
  sms:       SmsOption
  /** "SMS from my phone": the number Messages is opened with, or why not. */
  phone:     PhoneSmsOption
  /** False: there is no address to write to yet (FA-A.37). */
  hasEmail:  boolean
  /** The client's current offer file, when the marker is on (FA-A.35). */
  offer:     AttachableOffer | null
  /** The ready after-trip message to start from (FA-A.38). */
  afterTrip: string | null
  /** What "Generate draft" may write: the follow-ups of an inquiry that waits for the client, and the one due (FA-A.47). */
  followUps: { steps: readonly FollowUpStep[]; due: Due | null }
}

const stepLabel = (step: FollowUpStep) => (step === 'last' ? 'Last follow-up' : `Follow-up ${step} of 3`)
/** The one that is due, or the only one there is; otherwise an ordinary reply. */
const suggested = ({ steps, due }: Props['followUps']) => (due?.kind === 'client' ? due.step : steps.find(step => step === 'last') ?? null)

type Channelled = { id: string; channel: Channel }

/**
 * A reply to the client: typed at once (FA-A.38), or a hint → Generate draft → edit (FA-A.24), then Send
 * by e-mail (default) or SMS. A generated draft belongs to the channel it was generated for, own words go
 * by any; emptying the box lets go of the draft or of the ready after-trip message. The buttons stay
 * disabled while a request runs, and an error keeps the text and the attached files; only an offer that
 * changed since it was attached is taken off, to be attached again (FA-A.35). "SMS from my phone" saves
 * the message and opens Messages with it (FA-A.46); a draft for SMS goes both ways.
 */
export function Composer({ inquiryId, sms, phone, hasEmail, offer, afterTrip, followUps }: Props) {
  const [hint, setHint] = useState('')
  const [way, setWay] = useState<Way>('email')
  const channel = CHANNEL[way]
  /** Opens Messages with the message that was just saved. */
  const [messages, setMessages] = useState<string | null>(null)
  const byHand = way === 'phone' ? { fromPhone: true } : {}
  const [draft, setDraft] = useState<Channelled | null>(null)
  const [text, setText] = useState(afterTrip ?? '')
  const [ready, setReady] = useState(afterTrip != null)
  const [asking, setAsking] = useState(false)
  /** The id own words are sent under: the same for every click, so they go out once. */
  const written = useRef<Channelled | null>(null)
  const [busy, setBusy] = useState<'draft' | 'send' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const files = useReplyFiles(inquiryId)
  /** Undefined: nothing chosen, so what is suggested, also after the card was read again. */
  const [picked, setPicked] = useState<FollowUpStep | null>()
  const step = picked === null ? null : followUps.steps.find(s => s === picked) ?? suggested(followUps)

  function edit(value: string) {
    setText(value); setMessages(null)
    if (value.trim() !== '') return
    setDraft(null); setReady(false); setAsking(false); written.current = null
  }

  async function generate() {
    setAsking(false); setError(null); setBusy('draft')
    try {
      const result = await generateReplyDraft({ inquiryId, channel, hint, ...byHand, ...(step == null ? {} : { followUp: step }) }).catch(() => null)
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
    // Read before the box is emptied: what is saved is what Messages gets.
    const address = way === 'phone' && phone.ok ? smsAddress(phone.number, text.trim(), /Android/.test(navigator.userAgent)) : null
    setAsking(false); setError(null); setMessages(null); setBusy('send')
    startTransition(async () => {
      const result = await sendReply({
        inquiryId, channel: reply.channel, draftId: reply.id, body: text, ...files.toSend,
        ...(draft == null ? { written: true } : {}), ...(ready ? { afterTrip: true } : {}), ...byHand,
      }).catch(() => null)
      if (result?.ok === true && address != null) window.location.assign(address)
      // Together with the refreshed card: "Attach offer" must not offer the file that was just refused.
      startTransition(() => {
        setBusy(null)
        if (result == null) {
          setError(way === 'phone'
            ? 'It is not known whether this was saved, so Messages was not opened. Click again: it is saved only once.'
            : 'It is not known whether this was sent. Reload the page before sending again.')
        } else if (result.ok) { edit(''); setHint(''); setPicked(undefined); files.clear(); setMessages(address) }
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
      {followUps.steps.length > 0 && (
        <label className="block">
          <span className={SMALL_LABEL}>Draft</span>
          <select className={INPUT} value={String(step ?? '')} disabled={working} onChange={e => setPicked(followUps.steps.find(s => String(s) === e.target.value) ?? null)}>
            {followUps.steps.map(s => <option key={s} value={s}>{stepLabel(s)}</option>)}
            <option value="">Ordinary reply</option>
          </select>
        </label>
      )}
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
            <input type="radio" name="reply-channel" className="accent-primary" checked={way === 'email'} onChange={() => setWay('email')} /> e-mail
          </label>
          <label className={`flex min-h-11 items-center gap-2 lg:min-h-0 ${sms.ok ? '' : 'opacity-50'}`}>
            <input type="radio" name="reply-channel" className="accent-primary" checked={way === 'sms'} disabled={!sms.ok} onChange={() => setWay('sms')} /> SMS (USA/Canada only)
          </label>
          {(phone.ok || phone.reason !== 'no_phone') && (
            <label className={`flex min-h-11 items-center gap-2 lg:min-h-0 ${phone.ok ? '' : 'opacity-50'}`}>
              <input type="radio" name="reply-channel" className="accent-primary" checked={way === 'phone'} disabled={!phone.ok} onChange={() => setWay('phone')} /> SMS from my phone
            </label>
          )}
        </div>
        <Button tone="accent" onClick={send} disabled={working || stale || nowhere || misplaced || files.uploading || text.trim() === ''}>
          {way === 'phone' ? (busy === 'send' ? 'Saving…' : 'Save and open Messages') : busy === 'send' ? 'Sending…' : 'Send'}
        </Button>
      </fieldset>
      {nowhere && <AddEmail inquiryId={inquiryId} />}
      {messages != null && (
        <p role="status" className="text-[13.5px] text-primary">
          Saved in the conversation. Press send in Messages. <a href={messages} className="font-semibold underline">Open Messages again</a>
        </p>
      )}
      {!sms.ok && way !== 'phone' && <p className="text-[12.5px] text-muted">{sms.text}</p>}
      {!phone.ok && phone.reason !== 'no_phone' && <p className="text-[12.5px] text-muted">{phone.text}</p>}
      {stale && <p className="text-[12.5px] text-muted">The draft was written for {draft.channel === 'sms' ? 'SMS' : 'e-mail'}. Generate it again to send by {channel === 'sms' ? 'SMS' : 'e-mail'}.</p>}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}
