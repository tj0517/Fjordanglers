'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import type { ReviewClient } from '@fa/core/inquiries/review-clients'
import { COUNTRIES } from '@fa/db/shared/countries'
import { AUTHOR_NAME_MAX, CLIENT_COUNTRIES, QUOTE_MAX, TestimonialPayloadSchema, type TestimonialPayload } from '@fa/db/shared/testimonials'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { saveReview } from '@/actions/reviews'
import { PhotoField } from '@/components/photos/photo-field'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { firstNameOf } from '@/lib/first-name'
import { FindClient } from './find-client'

export interface ReviewFields {
  source: 'trustpilot' | 'direct'; link: string; text: string; name: string; country: string; rating: string; trip: string
  client: { id: string; name: string } | null
  photo: string | null; agreed: boolean; shown: boolean
}
type Filled = Partial<Pick<ReviewFields, 'country' | 'trip'>>

const SOURCES = [['trustpilot', 'Trustpilot'], ['direct', 'Sent to us directly']] as const
const FAILED = { success: false as const, error: 'No connection. Nothing was saved; try again.' }

/** One client review, in the order the person has it in front of them. The server checks everything again. */
export function ReviewForm({ id, initial, site }: { id: string | null; initial: ReviewFields; site: string }) {
  const router = useRouter()
  const [review, setReview] = useState(initial)
  /** What the chosen client filled in: another client replaces it, and what a person typed stays. */
  const [filled, setFilled] = useState<Filled>({})
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, run] = useLockedAction()
  const change = (patch: Partial<ReviewFields>) => { setError(null); setReview(now => ({ ...now, ...patch })) }

  function pick(client: ReviewClient) {
    const known: Filled = {
      ...(client.country != null ? { country: client.country } : {}),
      ...(client.tripCountry != null && (COUNTRIES as readonly string[]).includes(client.tripCountry) ? { trip: client.tripCountry } : {}),
    }
    const old = (field: 'country' | 'trip') => (known[field] == null && filled[field] != null && filled[field] === review[field] ? '' : review[field])
    change({ client: { id: client.id, name: client.name }, name: firstNameOf(client.name), country: old('country'), trip: old('trip'), ...known })
    setFilled(known)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const { source, link, text, name, country, rating, trip, client, photo, agreed, shown } = review
    if (source === 'trustpilot' && link.trim() === '') return setError('Paste the Trustpilot link first.')
    const payload: TestimonialPayload = {
      source, source_url: source === 'trustpilot' ? link : null, quote: text, author_name: name, author_country: country || null,
      rating: rating === '' ? null : Number(rating), trip_country: trip || null, inquiry_id: client?.id ?? null, photo_url: photo,
      consent_confirmed: agreed, is_active: shown,
    }
    const checked = TestimonialPayloadSchema.safeParse(payload)
    if (!checked.success) return setError(`${checked.error.issues[0].message}.`)
    setError(null)
    run(async () => {
      const result = await saveReview({ id, review: payload }).catch(() => FAILED)
      if (result.success) router.push('/reviews')
      else setError(result.error)
    })
  }

  return (
    <form onSubmit={submit} className={`flex max-w-[760px] flex-col gap-5 p-4 lg:p-5 ${CARD}`}>
      <fieldset className="flex flex-col gap-3">
        <legend className={SMALL_LABEL}>Where it comes from</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {SOURCES.map(([value, label]) => (
            <label key={value} className="flex min-h-9 cursor-pointer items-center gap-2 text-[13.5px]">
              <input type="radio" name="source" className="size-4 accent-primary" checked={review.source === value} onChange={() => change({ source: value })} />{label}
            </label>
          ))}
        </div>
        {review.source === 'trustpilot' && (
          <div>
            <label htmlFor="link" className={SMALL_LABEL}>Trustpilot link</label>
            <input id="link" inputMode="url" className={INPUT} placeholder="https://www.trustpilot.com/reviews/…" value={review.link} onChange={event => change({ link: event.target.value })} />
          </div>
        )}
      </fieldset>

      <div>
        <label htmlFor="text" className={SMALL_LABEL}>Review</label>
        <textarea id="text" rows={6} className={`${INPUT} resize-y`} value={review.text} onChange={event => change({ text: event.target.value })} />
        <span className={`mt-1.5 block text-[12.5px] ${review.text.trim().length > QUOTE_MAX ? 'text-danger' : 'text-muted'}`}>{review.text.trim().length}/{QUOTE_MAX}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div>
          <label htmlFor="name" className={SMALL_LABEL}>Name</label>
          <input id="name" className={INPUT} maxLength={AUTHOR_NAME_MAX} value={review.name} onChange={event => change({ name: event.target.value })} />
        </div>
        <div>
          <label htmlFor="country" className={SMALL_LABEL}>Country</label>
          <select id="country" className={INPUT} value={review.country} onChange={event => change({ country: event.target.value })}>
            <option value="">Not shown</option>
            {CLIENT_COUNTRIES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rating" className={SMALL_LABEL}>Rating</label>
          <select id="rating" className={INPUT} value={review.rating} onChange={event => change({ rating: event.target.value })}>
            <option value="">No rating</option>
            {[5, 4, 3, 2, 1].map(stars => <option key={stars} value={stars}>{stars} / 5</option>)}
          </select>
        </div>
      </div>

      <div role="group" aria-label="Client" className="flex flex-col gap-3">
        <div>
          <label htmlFor="client" className={SMALL_LABEL}>Client</label>
          {review.client == null ? <FindClient onPick={pick} /> : (
            <div className="flex min-h-9 flex-wrap items-center gap-3 text-[13.5px]">
              <strong className="font-semibold">{review.client.name}</strong>
              <Button size="sm" onClick={() => change({ client: null })}>Remove</Button>
            </div>
          )}
        </div>
        <div className="lg:w-1/2">
          <label htmlFor="trip" className={SMALL_LABEL}>Trip</label>
          <select id="trip" className={INPUT} value={review.trip} onChange={event => change({ trip: event.target.value })}>
            <option value="">No country: for any page</option>
            {COUNTRIES.map(country => <option key={country}>{country}</option>)}
          </select>
        </div>
      </div>

      <PhotoField label="Photo" url={review.photo} folder="testimonials" site={site} onChange={photo => change({ photo })} onBusy={setUploading} />

      <div className="flex flex-col gap-1">
        <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-[13.5px]">
          <input type="checkbox" className="size-4 flex-none accent-primary" checked={review.agreed} onChange={event => change(event.target.checked ? { agreed: true } : { agreed: false, shown: false })} />
          The client agreed that we use this photo and text
        </label>
        <label className={`flex min-h-9 items-center gap-2.5 text-[13.5px] ${review.agreed ? 'cursor-pointer' : 'text-muted'}`}>
          <input type="checkbox" className="size-4 flex-none accent-primary" checked={review.shown} disabled={!review.agreed} onChange={event => change({ shown: event.target.checked })} />
          Show on the website
        </label>
      </div>

      <div>
        <Button type="submit" tone="accent" disabled={busy || uploading}>{busy ? 'Saving…' : 'Save'}</Button>
        <ErrorText>{error}</ErrorText>
      </div>
    </form>
  )
}
