'use client'

import { useState } from 'react'
import { Link } from '@/components/ui/link'
import type { ClientChoice } from '@fa/core/inquiries/conversation-import'
import { ALL_COUNTRIES } from '@fa/db/shared/all-countries'
import { INQUIRY_ORIGINS, MESSAGE_MAX_LENGTH, type InquiryOrigin, type ScreenChannel, type ScreenConversation } from '@fa/db/shared/conversation-screens'
import { createInquiry } from '@/actions/conversations'
import { Button, buttonClass, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { clientText } from './client-picker'
import type { MessageRow } from './message-rows'

const ORIGIN_LABELS: Record<InquiryOrigin, string> = {
  instagram: 'Instagram', whatsapp: 'WhatsApp', email: 'E-mail', phone: 'Phone', facebook: 'Facebook', referral: 'Referral', other: 'Other',
}
const ORIGIN_OF: Record<ScreenChannel, InquiryOrigin> = { whatsapp: 'whatsapp', instagram: 'instagram', sms: 'phone' }

interface Props {
  /** 'YYYY-MM-DD' */
  today:   string
  /** From screenshots: what the AI read, and the messages as corrected so far. Null: typed by hand. */
  screens: { read: ScreenConversation; channel: ScreenChannel | null; rows: MessageRow[]; onRow: (row: MessageRow) => void } | null
  busy:    boolean
  setBusy: (busy: boolean) => void
  onCancel:  () => void
  onCreated: (created: { id: string; name: string }) => void
}

/** "New inquiry" (FA-A.37): a name and any one contact are enough. What the AI read is filled in, nothing is guessed. */
export function InquiryForm({ today, screens, busy, setBusy, onCancel, onCreated }: Props) {
  // Made once for this form, so that sending it twice makes one inquiry.
  const [id] = useState(() => crypto.randomUUID())
  const read = screens?.read
  const [fields, setFields] = useState({
    name: read?.contact.name ?? '', email: read?.contact.email ?? '', phone: read?.contact.phone ?? '', instagram: read?.contact.instagram ?? '',
    country: read?.trip.country ?? '', people: read?.trip.people?.toString() ?? '',
    origin: read?.channel == null ? '' : ORIGIN_OF[read.channel] as string, receivedOn: today, message: '',
  })
  const [dates, setDates] = useState<string[]>(read?.trip.dates ?? [])
  const [error, setError] = useState<string | null>(null)
  const [exists, setExists] = useState<ClientChoice[]>([])
  const set = (name: keyof typeof fields) => (e: { target: { value: string } }) => { setFields({ ...fields, [name]: e.target.value }); setExists([]) }

  // From screenshots "When" and "First message" are the client's first message itself, corrected in one place.
  const first = screens?.rows.find(r => r.from === 'client') ?? null
  const unready = screens != null && (screens.channel == null || screens.rows.length === 0 || screens.rows.some(r => r.day == null || r.text.trim() === ''))
  const contact = [fields.email, fields.phone, fields.instagram].some(value => value.trim() !== '')

  async function create(anyway: boolean) {
    setError(null); setBusy(true)
    try {
      const people = fields.people.trim() === '' ? null : Number(fields.people)
      const result = await createInquiry({
        ...fields, id, people, dates: dates.filter(d => d !== ''), origin: fields.origin === '' ? null : fields.origin, anyway,
        conversation: screens == null ? null : { channel: screens.channel, messages: screens.rows },
      }).catch(() => null)
      if (result == null) setError('Not saved. Please try again.')
      else if (result.ok) onCreated(result)
      else if (result.message == null) setExists(result.exists)
      else setError(result.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form aria-label="New inquiry" className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); if (!busy) void create(false) }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field label="Name"><input className={INPUT} required maxLength={200} value={fields.name} onChange={set('name')} /></Field>
        <Field label="E-mail"><input type="email" className={INPUT} maxLength={200} value={fields.email} onChange={set('email')} /></Field>
        <Field label="Phone"><input type="tel" className={INPUT} maxLength={40} value={fields.phone} onChange={set('phone')} /></Field>
        <Field label="Instagram"><input className={INPUT} maxLength={200} value={fields.instagram} onChange={set('instagram')} /></Field>
        <Field label="Trip country">
          <select className={INPUT} value={fields.country} onChange={set('country')}>
            <option value="" />
            {ALL_COUNTRIES.map(country => <option key={country} value={country}>{country}</option>)}
          </select>
        </Field>
        <Field label="Number of people"><input type="number" min={1} max={50} className={INPUT} value={fields.people} onChange={set('people')} /></Field>
        <div className="min-w-0" role="group" aria-label="Dates">
          <span className={SMALL_LABEL}>Dates</span>
          <div className="space-y-2">
            {dates.map((date, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="date" aria-label={`Date ${i + 1}`} className={INPUT} value={date} onChange={e => setDates(dates.map((d, j) => (j === i ? e.target.value : d)))} />
                <Button onClick={() => setDates(dates.filter((_, j) => j !== i))} aria-label={`Remove date ${i + 1}`}>Remove</Button>
              </div>
            ))}
            <Button onClick={() => setDates([...dates, ''])}>Add date</Button>
          </div>
        </div>
        <Field label="Where it came from">
          <select className={INPUT} value={fields.origin} onChange={set('origin')}>
            <option value="" />
            {INQUIRY_ORIGINS.map(origin => <option key={origin} value={origin}>{ORIGIN_LABELS[origin]}</option>)}
          </select>
        </Field>
        <Field label="When">
          {screens == null
            ? <input type="date" className={INPUT} required max={today} value={fields.receivedOn} onChange={set('receivedOn')} />
            : <input type="date" className={INPUT} max={today} disabled={first == null} value={first?.day ?? ''}
                onChange={e => { if (first != null) screens.onRow({ ...first, day: e.target.value || null, check: false }) }} />}
        </Field>
        <Field label="First message" wide>
          {screens == null
            ? <textarea className={`${INPUT} block min-h-20 lg:min-h-20`} maxLength={MESSAGE_MAX_LENGTH} value={fields.message} onChange={set('message')} />
            : <textarea className={`${INPUT} block min-h-20 lg:min-h-20`} maxLength={MESSAGE_MAX_LENGTH} disabled={first == null} value={first?.text ?? ''}
                onChange={e => { if (first != null) screens.onRow({ ...first, text: e.target.value, cut: false }) }} />}
        </Field>
      </fieldset>

      {exists.length > 0 ? (
        <div role="status" className="flex flex-col gap-2 rounded-card border border-control px-4 py-3">
          <p className="font-semibold">A client with this contact is already in the panel.</p>
          {exists.map(client => (
            <div key={client.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 break-words">{clientText(client)}<span className="text-muted"> · {client.contact}</span></span>
              <Link href={`/inquiries/${client.id}`} className={buttonClass('plain', 'sm')}>Open this card</Link>
            </div>
          ))}
          <div><Button disabled={busy} onClick={() => void create(true)}>Create a new inquiry anyway</Button></div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button type="submit" tone="accent" disabled={busy || unready || !contact || fields.name.trim() === ''}>{busy ? 'Saving…' : 'Create inquiry'}</Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <label className={`block min-w-0 ${wide ? 'sm:col-span-2' : ''}`}><span className={SMALL_LABEL}>{label}</span>{children}</label>
}
