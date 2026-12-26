'use client'

import { useEffect, useRef, useState } from 'react'
import { Link } from '@/components/ui/link'
import type { ClientChoice } from '@fa/core/inquiries/conversation-import'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import {
  SCREEN_CHANNELS, SCREENSHOTS_MAX, SCREENSHOTS_TOO_MANY_TEXT, SCREENSHOTS_UNREADABLE_TEXT, type ScreenChannel, type ScreenConversation,
} from '@fa/db/shared/conversation-screens'
import { addToConversation, compareConversation, readScreenshots } from '@/actions/conversations'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE } from '@/components/ui/controls'
import { ErrorBox } from '@/components/ui/states'
import { dayOf } from '@/lib/inquiry-list'
import { prepareScreenshots, screenshotsForm, type PreparedScreenshot } from '@/lib/shrink-screenshots'
import { ClientPicker, clientText } from './client-picker'
import { InquiryForm } from './inquiry-form'
import { MessageRows, type MessageRow } from './message-rows'

const CHANNEL_LABELS: Record<ScreenChannel, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', sms: 'SMS' }
const messagesText = (count: number) => `${count} ${count === 1 ? 'message' : 'messages'}`

interface Review {
  read:    ScreenConversation
  channel: ScreenChannel | null
  rows:    MessageRow[]
  choices: ClientChoice[]
  /** The proposed or the chosen client; null while a person has to choose. */
  client:  ClientChoice | null
  /** The client was proposed, not chosen by a person. */
  proposed: boolean
  /** Keys of the rows the client's conversation holds already. */
  known:   ReadonlySet<number>
}
type Step =
  | { at: 'drop' }
  | { at: 'reading' }
  | { at: 'failed'; message: string }
  | { at: 'review'; review: Review; picking: boolean }
  | { at: 'form'; review: Review | null }

/**
 * Conversations from outside the panel (FA-A.37, agreed with tj 25 Dec): drop the screenshots, the AI
 * reads them and says whose they are, a person corrects and adds them. Nothing is saved before "Add to
 * conversation" or "Create inquiry"; the screenshots live only in this page.
 */
export function AddConversation({ inquiries, now }: { inquiries: InquiryListItem[]; now: number }) {
  const today = dayOf(now)
  const [step, setStep] = useState<Step>({ at: 'drop' })
  const [pictures, setPictures] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ text: string; id: string; note: string | null } | null>(null)
  const files = useRef<File[]>([])
  /** Counts the runs: an answer of a cancelled one is dropped. */
  const run = useRef(0)

  // The pictures are addresses into this page's memory; they are given back when they leave the screen.
  useEffect(() => () => pictures.forEach(url => URL.revokeObjectURL(url)), [pictures])

  function reset() {
    run.current++
    files.current = []
    setPictures([]); setError(null); setBusy(false); setStep({ at: 'drop' })
  }

  async function read(dropped: File[]) {
    if (dropped.length === 0) return
    setDone(null); setError(null)
    if (dropped.length > SCREENSHOTS_MAX) { setError(SCREENSHOTS_TOO_MANY_TEXT); return }
    const mine = ++run.current
    files.current = dropped
    setPictures([]); setStep({ at: 'reading' })
    const prepared: PreparedScreenshot[] | null = await prepareScreenshots(dropped).catch(() => null)
    if (run.current !== mine) return
    if (prepared == null) { setStep({ at: 'failed', message: SCREENSHOTS_UNREADABLE_TEXT }); return }
    setPictures(prepared.map(p => URL.createObjectURL(p.blob)))
    const answer = await readScreenshots(screenshotsForm(prepared)).catch(() => null)
    if (run.current !== mine) return
    if (answer == null || !answer.ok) { setStep({ at: 'failed', message: answer?.message ?? SCREENSHOTS_UNREADABLE_TEXT }); return }
    const { conversation, proposal, known } = answer
    setStep({
      at: 'review', picking: false,
      review: {
        read: conversation, channel: conversation.channel, rows: conversation.messages.map((m, key) => ({ ...m, key })),
        choices: proposal.choices, client: proposal.best, proposed: true, known: new Set(known),
      },
    })
  }

  async function pick(review: Review, client: ClientChoice) {
    setError(null); setBusy(true)
    const mine = run.current
    const answer = await compareConversation({ inquiryId: client.id, messages: review.rows }).catch(() => null)
    if (run.current !== mine) return
    setBusy(false)
    if (answer == null || !answer.ok) { setError(answer?.message ?? 'The conversation could not be loaded. Please try again.'); return }
    setStep({ at: 'review', picking: false, review: { ...review, client, proposed: false, known: new Set(answer.known.map(i => review.rows[i].key)) } })
  }

  async function add(review: Review) {
    if (review.client == null) return
    setError(null); setBusy(true)
    const { id } = review.client
    // Those already there go too: they say where the new ones belong. The server leaves them out again.
    const messages = review.rows.filter(r => r.day != null)
    const result = await addToConversation({ inquiryId: id, channel: review.channel, messages }).catch(() => null)
    setBusy(false)
    if (result == null) setError('Not saved. Please try again.')
    else if (!result.ok) setError(result.message)
    else {
      reset()
      setDone({ id, text: `${messagesText(result.added)} added to ${result.name}`, note: result.phaseOk ? null : 'The phase could not be updated. Check it on the card.' })
    }
  }

  const change = (at: 'review' | 'form', review: Review, next: Partial<Review>) => {
    const changed = { ...review, ...next }
    setStep(at === 'form' ? { at, review: changed } : { at, review: changed, picking: false })
  }
  const onRow = (at: 'review' | 'form', review: Review) => (row: MessageRow) => change(at, review, { rows: review.rows.map(r => (r.key === row.key ? row : r)) })
  const onRemove = (at: 'review' | 'form', review: Review) => (key: number) => change(at, review, { rows: review.rows.filter(r => r.key !== key) })
  const channel = (at: 'review' | 'form', review: Review) => (
    <select aria-label="Channel" className={`${INPUT} lg:w-[170px]`} disabled={busy} value={review.channel ?? ''} onChange={e => change(at, review, { channel: SCREEN_CHANNELS.find(c => c === e.target.value) ?? null })}>
      {review.channel == null && <option value="">Choose the channel</option>}
      {SCREEN_CHANNELS.map(c => <option key={c} value={c}>{CHANNEL_LABELS[c]}</option>)}
    </select>
  )

  if (step.at === 'drop') {
    return (
      <section aria-label="Add a conversation" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-stretch gap-2">
          <DropArea onFiles={dropped => void read(dropped)} />
          <Button className="self-center" onClick={() => { setDone(null); setError(null); setStep({ at: 'form', review: null }) }}>New inquiry</Button>
        </div>
        <ErrorText>{error}</ErrorText>
        {done != null && (
          <p role="status">
            {done.text}. <Link href={`/inquiries/${done.id}`} className="font-medium underline">Open the card</Link>
            {done.note != null && <span className="text-danger"> {done.note}</span>}
          </p>
        )}
      </section>
    )
  }

  if (step.at === 'form' && step.review == null) {
    return (
      <section aria-label="New inquiry" className={`${CARD} flex flex-col gap-3.5 p-4`}>
        <h2 className={SECTION_TITLE}>New inquiry</h2>
        <InquiryForm key="typed" today={today} screens={null} busy={busy} setBusy={setBusy} onCancel={reset} onCreated={created} />
      </section>
    )
  }

  return (
    <section aria-label="Screenshots" className={`${CARD} grid items-start gap-4 p-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6`}>
      <ul aria-label="Screenshots" className="flex max-h-[70vh] gap-3 overflow-auto lg:flex-col">
        {pictures.map((url, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- a picture in this page's memory, which next/image cannot serve
          <li key={url} className="flex-shrink-0"><img src={url} alt={`Screenshot ${i + 1}`} className="max-h-[70vh] w-auto max-w-[220px] rounded-control border border-line lg:max-h-none lg:w-full lg:max-w-none" /></li>
        ))}
      </ul>
      <div className="flex min-w-0 flex-col gap-3.5">{panel()}</div>
    </section>
  )

  function created({ id, name }: { id: string; name: string }) {
    reset()
    setDone({ id, text: `New inquiry: ${name}`, note: null })
  }

  function panel() {
    if (step.at === 'reading') {
      return <><p role="status" className="text-muted">Reading…</p><div><Button onClick={reset}>Cancel</Button></div></>
    }
    if (step.at === 'failed') {
      return (
        <>
          <ErrorBox>{step.message}</ErrorBox>
          <div className="flex gap-2"><Button onClick={reset}>Cancel</Button><Button tone="primary" onClick={() => void read(files.current)}>Try again</Button></div>
        </>
      )
    }
    if (step.at === 'form' && step.review != null) {
      const { review } = step
      return (
        <>
          <h2 className={SECTION_TITLE}>New inquiry</h2>
          {channel('form', review)}
          <MessageRows rows={review.rows} today={today} disabled={busy} onChange={onRow('form', review)} onRemove={onRemove('form', review)} />
          <InquiryForm key="screens" today={today} screens={{ read: review.read, channel: review.channel, rows: review.rows, onRow: onRow('form', review) }}
            busy={busy} setBusy={setBusy} onCancel={reset} onCreated={created} />
        </>
      )
    }
    if (step.at !== 'review') return null
    const { review, picking } = step
    const { client } = review
    const fresh = review.rows.filter(r => !review.known.has(r.key))
    const skipped = review.rows.length - fresh.length
    const choosing = client == null || picking
    const newInquiry = <Button disabled={busy} onClick={() => { setError(null); setStep({ at: 'form', review: { ...review, known: new Set() } }) }}>New inquiry</Button>
    return (
      <>
        {client != null && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="min-w-0 break-words font-semibold">{review.proposed ? 'Looks like: ' : 'Client: '}{clientText(client)}</p>
            {!picking && <Button size="sm" disabled={busy} onClick={() => setStep({ ...step, picking: true })}>Change client</Button>}
          </div>
        )}
        {choosing && (
          <div className="flex flex-col gap-2">
            {client == null && <p className="font-semibold">{review.choices.length > 0 ? 'Which client is it?' : 'No client in the panel fits.'}</p>}
            <ClientPicker choices={review.choices.filter(c => c.id !== client?.id)} inquiries={inquiries} disabled={busy} onPick={chosen => void pick(review, chosen)} />
            <div>{newInquiry}</div>
          </div>
        )}
        {channel('review', review)}
        {fresh.length > 0 && <MessageRows rows={fresh} today={today} disabled={busy} onChange={onRow('review', review)} onRemove={onRemove('review', review)} />}
        {skipped > 0 && <p className="text-muted">{messagesText(skipped)} already in the conversation, skipped</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={reset}>Cancel</Button>
          <Button tone="accent" onClick={() => void add(review)} disabled={busy || choosing || review.channel == null || fresh.length === 0 || fresh.some(r => r.day == null)}>
            {busy ? 'Saving…' : 'Add to conversation'}
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </>
    )
  }
}

function DropArea({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  return (
    <label
      className={`flex min-h-[76px] flex-1 cursor-pointer flex-wrap items-center justify-center gap-x-1 rounded-card border border-dashed px-4 py-3 text-center text-muted transition-colors focus-within:border-primary hover:border-control-strong ${over ? 'border-primary bg-selected' : 'border-control bg-surface'}`}
      onDragOver={e => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]) }}
    >
      Drop screenshots here, or <span className="font-medium text-primary underline">choose files</span>
      <input type="file" multiple accept="image/*" className="sr-only"
        onChange={e => { const chosen = [...(e.target.files ?? [])]; e.target.value = ''; onFiles(chosen) }} />
    </label>
  )
}
