'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  mentionsPrice, OFFER_FIELD_LABELS, OFFER_FIELDS, offerFieldText, otherConfirmedDates, parseOfferDates, type OfferFieldName, type OfferPassage,
} from '@fa/core/offers/fields'
import type { OfferFieldView, OfferReadingView } from '@fa/core/offers/offer-reading'
import { confirmOffer, pickOfferFieldOption, readOfferAgain, saveOfferField, setOfferFieldTick } from '@/actions/client-offer'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { dateText, dayOf } from '@/lib/inquiry-list'
import type { NoticeView } from '@/lib/offer-notice'
import { useSave } from '@/lib/use-save'
import { NotifyGuide } from './notify-guide'

/** How often the card asks for the result while the file is being read. */
const ASK_AGAIN_MS = 3000
const LONG: readonly OfferFieldName[] = ['area', 'plan', 'fish_method', 'lodging', 'getting_there', 'included', 'not_included']
const NOTE = 'text-[12.5px] text-muted'

/**
 * What the offer file says, field by field (FA-A.36, agreed with tj 24 Dec). AI proposes, with the words
 * it took each value from; a person ticks. "Confirm" gives the ticked fields to the guide.
 */
export function OfferFields({ inquiryId, fileId, reading, notice, now }: {
  inquiryId: string; fileId: string; reading: OfferReadingView; notice: NoticeView; now: number
}) {
  const { state, fields, published, confirmed } = reading
  const router = useRouter()
  const { run, error, pending } = useSave()
  const waiting = state === 'reading'
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => router.refresh(), ASK_AGAIN_MS)
    return () => clearInterval(timer)
  }, [waiting, router])

  const ticked = fields.filter(f => f.ticked).length
  const canConfirm = !waiting && fields.length > 0
  const nothingNew = published?.thisFile === true && !fields.some(f => f.changed)

  return (
    <section aria-label="Read from the file" className="border-t border-line pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-semibold">Read from the file</h3>
        {canConfirm && <span className="text-muted">{ticked} of {OFFER_FIELDS.length} confirmed</span>}
      </div>
      {published != null && !published.thisFile && (
        <p className="mt-2">New file, not confirmed. The guide still sees the version from {dateText(dayOf(Date.parse(published.at)), dayOf(now))}.</p>
      )}
      {waiting && <p role="status" className="mt-2 text-muted">Reading the file…</p>}
      {state === 'failed' && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p>Couldn’t read the file. Fill in the fields or try again.</p>
          <Button size="sm" disabled={pending} onClick={() => run(() => readOfferAgain({ inquiryId, fileId }), () => {})}>Try again</Button>
        </div>
      )}
      {state === 'no_text' && <p className="mt-2">This file has no text we can read. Fill in the fields or upload a version with text.</p>}
      {canConfirm && (
        <ul className="mt-2 divide-y divide-line">
          {fields.map(field => (
            <Field key={field.field} inquiryId={inquiryId} fileId={fileId} field={field} wasRead={state === 'done'} confirmed={confirmed} />
          ))}
        </ul>
      )}
      {/* While a new file is being read, the guide still has the version before it and can be told about it. */}
      {(canConfirm || published != null) && (
        <NotifyGuide inquiryId={inquiryId} notice={notice} now={now}>
          {canConfirm && (
            <Button tone="primary" disabled={pending || ticked === 0 || nothingNew}
              onClick={() => run(() => confirmOffer({ inquiryId, fileId, rev: reading.rev }), () => {})}>Confirm</Button>
          )}
        </NotifyGuide>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}

function Field({ inquiryId, fileId, field: f, wasRead, confirmed }: {
  inquiryId: string; fileId: string; field: OfferFieldView; wasRead: boolean; confirmed: OfferReadingView['confirmed']
}) {
  const [open, setOpen] = useState(false)
  const { run, error, pending } = useSave()
  const label = OFFER_FIELD_LABELS[f.field]
  const ref = { inquiryId, fileId, field: f.field }
  const otherDates = f.field === 'dates' && f.value != null ? otherConfirmedDates(f.value, confirmed) : null
  const mustPick = f.value == null && f.options.length > 1
  const toggle = () => setOpen(!open)

  return (
    <li aria-label={label} className="py-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-0.5 sm:grid-cols-[110px_minmax(0,1fr)_auto]">
        <span className="col-span-2 text-muted sm:col-span-1">{label}</span>
        <div className="min-w-0">
          {f.value != null
            ? <button type="button" aria-expanded={open} onClick={toggle} className="w-full cursor-pointer whitespace-pre-line break-words text-left hover:underline">{offerFieldText(f.field, f.value)}</button>
            : <span className="text-muted">{mustPick ? `${f.options.length} options in the file` : wasRead && 'not in the file'}</span>}
          {f.typed != null && <p className={NOTE}>typed by {f.typed.by ?? 'a deleted account'}</p>}
          {otherDates != null && <p className={NOTE}>Differs from the confirmed dates ({otherDates})</p>}
          {f.value != null && mentionsPrice(f.value) && <p className={NOTE}>This text mentions a price. The guide will see it.</p>}
          {f.changed && <p className={NOTE}>Changed since the guide’s version</p>}
        </div>
        {f.value == null
          ? <Button size="sm" aria-expanded={open} onClick={toggle}>{mustPick ? 'Pick one' : 'Fill in'}</Button>
          : <input type="checkbox" aria-label={`${label}: checked`} className="mt-0.5 size-5 accent-primary lg:size-4" disabled={pending}
              checked={pending ? !f.ticked : f.ticked} onChange={() => run(() => setOfferFieldTick({ ...ref, rev: f.rev, on: !f.ticked }), () => {})} />}
      </div>
      <ErrorText>{error}</ErrorText>
      {open && <Details inquiryId={inquiryId} fileId={fileId} field={f} onDone={() => setOpen(false)} />}
    </li>
  )
}

function Passages({ passages }: { passages: OfferPassage[] }) {
  return passages.map((p, i) => (
    <p key={i} className={`${NOTE} break-words`}><q>{p.quote}</q>{p.page != null && ` · page ${p.page}`}</p>
  ))
}

/** The words of the file, its options when there are several, and the form. */
function Details({ inquiryId, fileId, field: f, onDone }: { inquiryId: string; fileId: string; field: OfferFieldView; onDone: () => void }) {
  // What the person had before them: somebody else's later change is refused, not written over.
  const [rev] = useState(f.rev)
  const { run, error, pending } = useSave()
  const ref = { inquiryId, fileId, field: f.field, rev }
  const label = OFFER_FIELD_LABELS[f.field]
  const several = f.options.length > 1

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '')
    const value = f.field === 'dates' ? `${text('from')}/${text('to')}` : text('value')
    run(() => saveOfferField({ ...ref, value }), result => { if (result.ok) onDone() })
  }
  const dates = f.field === 'dates' ? parseOfferDates(f.value ?? '') : null

  return (
    <div className="mt-2 flex flex-col gap-3 sm:pl-[126px]">
      {several
        ? <ul aria-label={`${label}: options in the file`} className="flex flex-col gap-3">
            {f.options.map((option, i) => (
              <li key={i} className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="whitespace-pre-line break-words">{offerFieldText(f.field, option.value)}</p>
                  <Passages passages={option.passages} />
                </div>
                <Button size="sm" tone={f.picked === i ? 'pressed' : 'plain'} aria-pressed={f.picked === i} disabled={pending}
                  onClick={() => run(() => pickOfferFieldOption({ ...ref, option: i }), result => { if (result.ok) onDone() })}>Pick</Button>
              </li>
            ))}
          </ul>
        : f.options.length === 1 && <div><Passages passages={f.options[0].passages} /></div>}
      {(f.value != null || !several) && (
        <form onSubmit={submit} className="flex flex-col gap-2">
          {f.field === 'dates'
            ? <div className="flex flex-wrap gap-2">
                <span><input type="date" name="from" required aria-label="First day" defaultValue={dates?.from} className={INPUT} /></span>
                <span><input type="date" name="to" required aria-label="Last day" defaultValue={dates?.to} className={INPUT} /></span>
              </div>
            : LONG.includes(f.field)
              ? <textarea name="value" required rows={4} aria-label={label} defaultValue={f.value ?? ''} className={INPUT} />
              : <input name="value" required aria-label={label} defaultValue={f.value ?? ''} className={INPUT} />}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>Save</Button>
            <Button size="sm" disabled={pending} onClick={onDone}>Cancel</Button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
