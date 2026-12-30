'use client'

import { useState } from 'react'
import type { GuideRequestChoices } from '@fa/core/guide-requests/choices'
import type { GuideCalendar as Calendar } from '@fa/db/guides/calendar'
import { askGuide, guideCalendar, type AskGuideAnswer } from '@/actions/guide-requests'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { ErrorBox } from '@/components/ui/states'
import type { SentRequest } from '@/lib/sent-requests'
import { GuideCalendar } from './guide-calendar'
import { GuidePicker } from './guide-picker'
import { SentRequests } from './sent-requests'

type Via = 'app' | 'whatsapp'
type Sent = Extract<AskGuideAnswer, { ok: true }>

interface Props {
  inquiryId: string
  choices:   GuideRequestChoices
  requests:  SentRequest[]
  now:       number
}

/**
 * Ask a guide whether a day trip date is free (FA-A.27, agreed with tj 21 Dec): a guide (those who guide
 * where the inquiry is about on top, FA-A.17), the inquiry's dates (a change is saved to the inquiry), a note for the
 * WhatsApp message only, and Send — through the app by default, or by WhatsApp from my phone. The chosen
 * guide's calendar stands beside the form, and the requests that went out under the title (FA-A.46).
 */
export function AskGuide({ inquiryId, choices, requests, now }: Props) {
  const [open, setOpen] = useState(false)
  const [guideId, setGuideId] = useState('')
  const [dates, setDates] = useState<string[]>(choices.dates)
  const [note, setNote] = useState('')
  const [via, setVia] = useState<Via>('app')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  const [copied, setCopied] = useState(false)
  /** By guide, as they are chosen; 'failed': it could not be read. */
  const [calendars, setCalendars] = useState<Record<string, Calendar | 'failed'>>({})

  const guide = choices.guides.find(g => g.id === guideId) ?? null
  const whatsApp = guide?.hasWhatsApp === true

  function start() {
    setOpen(true); setSent(null); setError(null); setCopied(false)
    setGuideId(''); setDates(choices.dates); setNote(''); setVia('app')
  }

  function pick(id: string) {
    setGuideId(id); setVia('app')
    void guideCalendar(id).catch(() => null).then(read => setCalendars(known => ({ ...known, [id]: read ?? 'failed' })))
  }

  async function send() {
    if (guideId === '') return
    setError(null); setBusy(true)
    try {
      const result = await askGuide({ inquiryId, guideId, dates: dates.filter(d => d !== ''), note, via: whatsApp ? via : 'app' }).catch(() => null)
      if (result == null) setError('It is not known whether this was sent. Reload the page before sending again.')
      else if (result.ok) { setSent(result); setOpen(false) }
      else setError(result.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Ask guide">
      <div className="mt-8 mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-foreground text-lg font-bold f-display">Guide</h2>
        {!open && <Button onClick={start}>Ask guide</Button>}
      </div>

      <SentRequests requests={requests} now={now} />

      {sent != null && !open && <SentLink sent={sent} copied={copied} onCopied={() => setCopied(true)} onCopyFailed={() => setError('Copy failed. Select the link and copy it.')} />}

      {open && (
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6">
        <form className="min-w-0 text-sm f-body text-foreground" onSubmit={e => { e.preventDefault(); void send() }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <span aria-hidden className={SMALL_LABEL}>Guide</span>
              <GuidePicker label="Guide" guides={choices.guides} value={guideId} disabled={busy} onPick={pick} />
            </div>

            <fieldset className="min-w-0" disabled={busy}>
              <legend className={SMALL_LABEL}>Dates</legend>
              <div className="space-y-2">
                {dates.map((date, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="date" aria-label={`Date ${i + 1}`} className={INPUT} value={date}
                      onChange={e => setDates(dates.map((d, j) => (j === i ? e.target.value : d)))} />
                    <Button onClick={() => setDates(dates.filter((_, j) => j !== i))} aria-label={`Remove date ${i + 1}`}>Remove</Button>
                  </div>
                ))}
                {dates.length === 0 && <p className="text-foreground/55">No dates: the guide sees “flexible dates”.</p>}
                <Button onClick={() => setDates([...dates, ''])}>Add date</Button>
              </div>
            </fieldset>
          </div>

          <fieldset className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1" disabled={busy}>
            <legend className="sr-only">Send by</legend>
            <span className="text-primary/60">Send:</span>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="ask-guide-via" checked={!whatsApp || via === 'app'} onChange={() => setVia('app')} /> through the app
            </label>
            <label className={`flex items-center gap-1.5 ${whatsApp ? '' : 'opacity-50'}`}>
              <input type="radio" name="ask-guide-via" checked={whatsApp && via === 'whatsapp'} disabled={!whatsApp} onChange={() => setVia('whatsapp')} /> WhatsApp link (from my phone)
            </label>
          </fieldset>
          {guide != null && !whatsApp && (
            <p className="mt-1 text-foreground/55">No WhatsApp number for this guide. Without the app you get the link to pass on yourself.</p>
          )}

          <label className="mt-3 block">
            <span className={SMALL_LABEL}>Note (WhatsApp message only)</span>
            <textarea className={`${INPUT} min-h-20`} maxLength={500} value={note} disabled={busy || !whatsApp || via !== 'whatsapp'}
              onChange={e => setNote(e.target.value)} />
          </label>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <Button onClick={() => { setOpen(false); setError(null) }} disabled={busy}>Cancel</Button>
            <Button tone="primary" onClick={() => void send()} disabled={busy || guideId === ''}>{busy ? 'Sending…' : 'Send'}</Button>
          </div>
        </form>
        {guide != null && <ChosenCalendar key={guide.id} name={guide.name} calendar={calendars[guide.id]} dates={dates} />}
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}

function ChosenCalendar({ name, calendar, dates }: { name: string; calendar: Calendar | 'failed' | undefined; dates: string[] }) {
  if (calendar == null) return <p role="status" className="text-[13.5px] text-muted">Reading the calendar…</p>
  if (calendar === 'failed') return <ErrorBox>The calendar of {name} could not be read. Choose the guide again to retry.</ErrorBox>
  return <GuideCalendar name={name} calendar={calendar} dates={dates} />
}

/** What came back: the WhatsApp link to open, or the request link to copy and pass on. */
function SentLink({ sent, copied, onCopied, onCopyFailed }: { sent: Sent; copied: boolean; onCopied: () => void; onCopyFailed: () => void }) {
  return (
    <div className="mt-3 text-sm f-body text-foreground">
      {sent.waUrl != null ? (
        <p>
          Request created. <a href={sent.waUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Open WhatsApp</a> to send it from your phone.
        </p>
      ) : (
        <>
          <p>Request sent through the app. A guide without the app does not see it: pass this link on yourself.</p>
          <div className="mt-2 flex items-center gap-2">
            <input aria-label="Request link" readOnly value={sent.link} className={INPUT} onFocus={e => e.target.select()} />
            <Button onClick={() => { void navigator.clipboard.writeText(sent.link).then(onCopied, onCopyFailed) }}>{copied ? 'Copied' : 'Copy'}</Button>
          </div>
        </>
      )}
      {sent.warning != null && <p className="mt-1 text-foreground/55">{sent.warning}</p>}
    </div>
  )
}
