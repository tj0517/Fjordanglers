'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import type { NewPageChoices } from '@fa/db/hub-page-admin'
import { PAGE_SLUG_MAX, pageSlugFrom } from '@fa/db/shared/landing/new-page'
import { createBlankPage, createPageFromOffer, duplicatePage } from '@/actions/pages'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/guides/ui'

const WAYS = [['offer', 'From an experience'], ['blank', 'Blank'], ['copy', 'Duplicate']] as const
type Way = (typeof WAYS)[number][0]

/** The three ways to a new page of one country (FA-A.31). The server checks everything again. */
export function NewPageForm({ choices: { hubSlug, country, offers, sources } }: { choices: NewPageChoices }) {
  const router = useRouter()
  const [way, setWay] = useState<Way>('offer')
  const [offerId, setOfferId] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [slug, setSlug] = useState('')
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null)
  const [saving, run] = useLockedAction()

  function pickWay(next: Way) {
    setWay(next)
    setError(null)
    setOfferId('')
    setSlug('')
  }
  function pickOffer(id: string) {
    setOfferId(id)
    const offer = offers.find(o => o.id === id)
    if (offer != null) setSlug(pageSlugFrom(offer.slug))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    run(async () => {
      const address = { hubSlug, slug }
      const result = way === 'offer' ? await createPageFromOffer({ ...address, offerId })
        : way === 'blank' ? await createBlankPage(address)
        : await duplicatePage({ ...address, sourceId })
      if (result.success) router.push(`/pages/${result.pageId}`)
      else setError({ message: result.error, fields: result.fieldErrors ?? {} })
    })
  }

  return (
    <form onSubmit={submit} className={`mt-6 flex max-w-2xl flex-col gap-6 p-5 ${CARD}`}>
      <div role="radiogroup" aria-label="Start from" className="flex flex-wrap gap-2">
        {WAYS.map(([value, label]) => (
          <Button key={value} role="radio" aria-checked={way === value} tone={way === value ? 'primary' : 'plain'} disabled={saving} onClick={() => pickWay(value)}>{label}</Button>
        ))}
      </div>

      {way === 'offer' && (
        <Field id="offer" label="Experience" error={error?.fields.offerId}>
          <select id="offer" className={INPUT} value={offerId} disabled={saving} required onChange={e => pickOffer(e.target.value)}>
            <option value="">{offers.length === 0 ? `No experiences in ${country}` : 'Choose…'}</option>
            {offers.map(o => <option key={o.id} value={o.id}>{o.name}{o.draft ? ' (not active)' : ''}</option>)}
          </select>
        </Field>
      )}

      {way === 'copy' && (
        <Field id="source" label="Page to duplicate">
          <select id="source" className={INPUT} value={sourceId} disabled={saving} required onChange={e => setSourceId(e.target.value)}>
            <option value="">Choose…</option>
            {[...new Set(sources.map(s => s.country))].map(name => (
              <optgroup key={name} label={name}>
                {sources.filter(s => s.country === name).map(s => <option key={s.id} value={s.id}>{s.h1} — {s.path}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
      )}

      <Field id="slug" label="Address" error={error?.fields.slug} hint="It can be changed until the page is public for the first time.">
        <span className="flex items-center gap-1 text-sm f-body text-foreground/55">
          /{hubSlug}/
          <input id="slug" className={INPUT} value={slug} maxLength={PAGE_SLUG_MAX} disabled={saving} required autoComplete="off" spellCheck={false} onChange={e => setSlug(e.target.value)} />
        </span>
      </Field>

      <div>
        <Button type="submit" tone="primary" disabled={saving}>{saving ? 'Creating…' : 'Create page'}</Button>
        <p className="mt-2 text-xs f-body text-foreground/45">The page starts hidden.</p>
        <ErrorText>{error?.message ?? null}</ErrorText>
      </div>
    </form>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={SMALL_LABEL}>{label}</label>
      {children}
      {hint != null && <p className="mt-1 text-xs f-body text-foreground/45">{hint}</p>}
      <ErrorText>{error ?? null}</ErrorText>
    </div>
  )
}
