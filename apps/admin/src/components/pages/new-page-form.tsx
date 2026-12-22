'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import type { NewPageChoices } from '@fa/db/hub-page-admin'
import { PAGE_SLUG_MAX, pageSlugFrom } from '@fa/db/shared/landing/new-page'
import { createBlankPage, createPageFromOffer, duplicatePage } from '@/actions/pages'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'

const WAYS = [['offer', 'From an experience'], ['blank', 'Blank'], ['copy', 'Duplicate']] as const
type Way = (typeof WAYS)[number][0]
type Link = 'same' | 'other' | 'none'

/** The three ways to a new page of one country (FA-A.31). The server checks everything again. */
export function NewPageForm({ choices: { hubSlug, country, offers, sources } }: { choices: NewPageChoices }) {
  const router = useRouter()
  const [way, setWay] = useState<Way>('offer')
  const [offerId, setOfferId] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [link, setLink] = useState<Link>('none')
  const [slug, setSlug] = useState('')
  const [location, setLocation] = useState('')
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null)
  const [saving, run] = useLockedAction()
  const source = sources.find(s => s.id === sourceId)

  function pickWay(next: Way) {
    setWay(next)
    setError(null)
    setOfferId('')
    setSlug('')
    setLocation('')
  }
  function pickOffer(id: string) {
    setOfferId(id)
    const offer = offers.find(o => o.id === id)
    if (way !== 'offer' || offer == null) return
    setSlug(pageSlugFrom(offer.slug))
    setLocation(offer.region)
  }
  function pickSource(id: string) {
    setSourceId(id)
    setLink(sources.find(s => s.id === id)?.offer?.here ? 'same' : 'none')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    run(async () => {
      const address = { hubSlug, slug }
      const result = way === 'offer' ? await createPageFromOffer({ ...address, offerId, location })
        : way === 'blank' ? await createBlankPage(address)
        : await duplicatePage({ ...address, sourceId, link: link === 'other' ? { type: link, offerId } : { type: link } })
      if (result.success) router.push(`/pages/${result.pageId}`)
      else setError({ message: result.error, fields: result.fieldErrors ?? {} })
    })
  }

  const offerSelect = (
    <Field id="offer" label="Experience" error={error?.fields.offerId}>
      <select id="offer" className={INPUT} value={offerId} disabled={saving} required onChange={e => pickOffer(e.target.value)}>
        <option value="">{offers.length === 0 ? `No experiences in ${country}` : 'Choose…'}</option>
        {offers.map(o => <option key={o.id} value={o.id}>{o.name}{o.draft ? ' (not active)' : ''}</option>)}
      </select>
    </Field>
  )

  return (
    <form onSubmit={submit} className={`mt-6 flex max-w-2xl flex-col gap-6 p-5 ${CARD}`}>
      <div role="radiogroup" aria-label="Start from" className="flex flex-wrap gap-2">
        {WAYS.map(([value, label]) => (
          <Button key={value} role="radio" aria-checked={way === value} tone={way === value ? 'primary' : 'plain'} disabled={saving} onClick={() => pickWay(value)}>{label}</Button>
        ))}
      </div>

      {way === 'offer' && offerSelect}

      {way === 'copy' && (
        <>
          <Field id="source" label="Page to duplicate">
            <select id="source" className={INPUT} value={sourceId} disabled={saving} required onChange={e => pickSource(e.target.value)}>
              <option value="">Choose…</option>
              {[...new Set(sources.map(s => s.country))].map(name => (
                <optgroup key={name} label={name}>
                  {sources.filter(s => s.country === name).map(s => <option key={s.id} value={s.id}>{s.h1} — {s.path}</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
          <fieldset className="flex flex-col gap-2 text-sm f-body text-foreground" disabled={saving}>
            <legend className={SMALL_LABEL}>Linked experience</legend>
            <Choice value="same" link={link} pick={setLink} disabled={source?.offer?.here !== true}>
              The same experience{source?.offer != null && ` (${source.offer.name})`}
            </Choice>
            <Choice value="other" link={link} pick={setLink} disabled={offers.length === 0}>Another experience in {country}</Choice>
            <Choice value="none" link={link} pick={setLink}>No experience: prices are entered by hand</Choice>
          </fieldset>
          {link === 'other' && offerSelect}
        </>
      )}

      <Field id="slug" label="Address" error={error?.fields.slug} hint="It cannot be changed later.">
        <span className="flex items-center gap-1 text-sm f-body text-foreground/55">
          /{hubSlug}/
          <input id="slug" className={INPUT} value={slug} maxLength={PAGE_SLUG_MAX} disabled={saving} required autoComplete="off" spellCheck={false} onChange={e => setSlug(e.target.value)} />
        </span>
      </Field>

      {way === 'offer' && (
        <Field id="location" label="Location">
          <input id="location" className={INPUT} value={location} maxLength={200} disabled={saving} onChange={e => setLocation(e.target.value)} />
        </Field>
      )}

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

function Choice({ value, link, pick, disabled = false, children }: { value: Link; link: Link; pick: (link: Link) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className={`flex items-center gap-2 ${disabled ? 'text-foreground/45' : ''}`}>
      <input type="radio" name="link" value={value} checked={link === value} disabled={disabled} onChange={() => pick(value)} />
      <span>{children}</span>
    </label>
  )
}
