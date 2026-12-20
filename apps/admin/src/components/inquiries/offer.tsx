'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { CardOfferView, OfferFacts } from '@fa/core/offers/card-offer'
import { amountText, itemText, tripDatesText } from '@fa/core/offers/text'
import { ALLOWED_DEPOSIT_CURRENCIES } from '@fa/core/inquiries/deposit'
import { createLink, draftOffer, saveOffer } from '@/actions/offers'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/guides/ui'
import { useSave } from '@/lib/use-save'

const TYPED = 'typed'

interface Form {
  guideId:   string
  /** An entry id, or TYPED for the guide's price typed for this offer only. */
  entryId:   string
  anglers:   string
  days:      string
  dateFrom:  string
  dateTo:    string
  typed:     string
  currency:  string
  client:    string
}

interface Props {
  inquiryId: string
  view:      CardOfferView
  /** What the card knows about the trip, to start an empty form from. */
  trip:      { anglers: number | null; days: number | null }
}

const text = (n: number | null | undefined) => (n == null ? '' : String(n))

function formOf(view: CardOfferView, trip: Props['trip'], facts?: OfferFacts): Form {
  const o = facts == null ? view.offer : null
  return {
    guideId:  facts?.guideId ?? o?.guideId ?? '',
    entryId:  facts != null ? facts.entryId ?? '' : o == null ? '' : o.entryId ?? TYPED,
    anglers:  text(facts?.anglers ?? o?.anglers ?? trip.anglers),
    days:     text(facts?.days ?? o?.days ?? trip.days),
    dateFrom: facts?.dateFrom ?? o?.dateFrom ?? '',
    dateTo:   facts?.dateTo ?? o?.dateTo ?? '',
    typed:    '',
    currency: o?.currency ?? '',
    client:   '',
  }
}

/** The offer of the inquiry: draft it from the conversation, check it, change it, create its deposit link (FA-A.26). */
export function Offer({ inquiryId, view, trip }: Props) {
  const router = useRouter()
  const { offer } = view
  const [form, setForm] = useState<Form | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [link, setLink] = useState<{ url: string; warning: string | null } | null>(null)
  const [copied, setCopied] = useState(false)
  const { run, error, setError, pending } = useSave()
  const [busy, setBusy] = useState<'draft' | 'link' | null>(null)

  const expectedOfferId = offer?.id ?? null
  const shownLink = link?.url ?? (view.linkFresh ? view.linkUrl : null)

  async function draft() {
    setError(null); setNote(null); setLink(null); setBusy('draft')
    try {
      const result = await draftOffer({ inquiryId, expectedOfferId }).catch(() => null)
      if (result == null) setError('Not saved. Please try again.')
      else if (result.ok) { setForm(null); router.refresh() }
      else if (result.reason === 'open') { setNote(result.message); setForm(formOf(view, trip, result.facts)) }
      else { setError(result.message); router.refresh() }
    } finally {
      setBusy(null)
    }
  }

  async function makeLink() {
    if (offer == null) return
    setError(null); setCopied(false); setBusy('link')
    try {
      const result = await createLink({ inquiryId, offerId: offer.id }).catch(() => null)
      if (result == null) setError('The link could not be created. Please try again.')
      else if (result.ok) setLink({ url: result.url, warning: result.warning })
      else setError(result.message)
      router.refresh()
    } finally {
      setBusy(null)
    }
  }

  function save(current: Form) {
    const typed = current.entryId === TYPED
    run(() => saveOffer({
      inquiryId, expectedOfferId,
      isNew:      offer == null || note != null,
      guideId:    current.guideId,
      entryId:    typed ? null : current.entryId,
      typedPrice: typed ? { text: current.typed, currency: current.currency, label: '' } : null,
      anglers:    Number(current.anglers),
      days:       Number(current.days),
      dateFrom:   current.dateFrom === '' ? null : current.dateFrom,
      dateTo:     current.dateTo === '' ? null : current.dateTo,
      clientPrice: current.client.trim() === '' ? null : current.client,
    }), result => {
      if (result.ok || result.reason === 'stale') { setForm(null); setNote(null); setLink(null) }
      router.refresh()
    })
  }

  const working = pending || busy != null
  return (
    <section aria-label="Offer">
      <div className="mt-8 mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-foreground text-lg font-bold f-display">Offer</h2>
        {!view.readOnly && form == null && (
          <Button onClick={() => void draft()} disabled={working}>{busy === 'draft' ? 'Reading the conversation…' : 'Draft offer'}</Button>
        )}
      </div>

      {offer == null && form == null && <p className="text-sm f-body text-foreground/55">No offer yet.</p>}

      {offer != null && form == null && (
        <div className="text-sm f-body text-foreground">
          <p className="break-words">
            Guide: {offer.guideName ?? 'not chosen'} · {itemText(offer.label, offer.days, offer.entryDays)}
            {offer.anglers != null && <> · {offer.anglers} {offer.anglers === 1 ? 'angler' : 'anglers'}</>}
            {tripDatesText(offer.dateFrom, offer.dateTo) != null && <> · {tripDatesText(offer.dateFrom, offer.dateTo)}</>}
          </p>
          <p className="mt-1 break-words">
            Client price <strong>{amountText(offer.clientCents, offer.currency)}</strong>
            {offer.depositCents != null && <> · Deposit <strong>{amountText(offer.depositCents, offer.currency)}</strong></>}
            {offer.guideCents != null && <> · To the guide <strong>{amountText(offer.guideCents, offer.currency)}</strong></>}
          </p>
          {view.readOnly ? (
            <p className="mt-2 text-foreground/55">The deposit is paid: the offer is read-only.</p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <Button onClick={() => { setError(null); setNote(null); setForm(formOf(view, trip)) }} disabled={working}>Edit</Button>
              <Button tone="primary" onClick={() => void makeLink()} disabled={working || view.linkBlock != null}
                title={view.linkBlock ?? undefined}>{busy === 'link' ? 'Creating…' : 'Create Link'}</Button>
            </div>
          )}
          {!view.readOnly && view.linkBlock != null && offer.depositCents != null && (
            <p className="mt-1 text-right text-foreground/55">{view.linkBlock}</p>
          )}
          {shownLink != null && !view.readOnly && (
            <div className="mt-3 flex items-center gap-2">
              <input aria-label="Payment link" readOnly value={shownLink} className={INPUT} onFocus={e => e.target.select()} />
              <Button onClick={() => { void navigator.clipboard.writeText(shownLink).then(() => setCopied(true), () => setError('Copy failed. Select the link and copy it.')) }}>
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          )}
          {link?.warning != null && <p className="mt-1 text-foreground/55">{link.warning}</p>}
        </div>
      )}

      {form != null && (
        <OfferForm
          form={form} view={view} note={note} pending={pending}
          onChange={setForm}
          onSave={() => save(form)}
          onCancel={() => { setError(null); setNote(null); setForm(null) }}
        />
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className={SMALL_LABEL}>{label}</span>{children}</label>
}

function OfferForm({ form, view, note, pending, onChange, onSave, onCancel }: {
  form: Form; view: CardOfferView; note: string | null; pending: boolean
  onChange: (form: Form) => void; onSave: () => void; onCancel: () => void
}) {
  const entries = view.choices.entries.filter(e => e.guideId === form.guideId)
  const typed = form.entryId === TYPED
  const set = (patch: Partial<Form>) => onChange({ ...form, ...patch })
  return (
    <form className="text-sm f-body text-foreground" onSubmit={e => { e.preventDefault(); onSave() }}>
      {note != null && <p className="mb-3 rounded-xl border border-accent/40 bg-accent/5 px-3 py-2 break-words">{note}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Guide">
          <select className={INPUT} required disabled={pending} value={form.guideId} onChange={e => set({ guideId: e.target.value, entryId: '' })}>
            <option value="">Choose a guide</option>
            {view.choices.guides.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <Field label="Price-list item">
          <select className={INPUT} required disabled={pending || form.guideId === ''} value={form.entryId} onChange={e => set({ entryId: e.target.value })}>
            <option value="">Choose an item</option>
            {entries.map(e => (
              <option key={e.id} value={e.id}>
                {e.name} · {e.days === 1 ? 'per day' : `${e.days} days`} · {e.currency}{e.area != null ? ` · ${e.area}` : ''} · {e.anglers.join(', ')} anglers
              </option>
            ))}
            <option value={TYPED}>No confirmed price: type the guide&apos;s price</option>
          </select>
        </Field>
        <Field label="Anglers"><input className={INPUT} required inputMode="numeric" disabled={pending} value={form.anglers} onChange={e => set({ anglers: e.target.value })} /></Field>
        <Field label="Days"><input className={INPUT} required inputMode="numeric" disabled={pending} value={form.days} onChange={e => set({ days: e.target.value })} /></Field>
        <Field label="First day"><input type="date" className={INPUT} disabled={pending} value={form.dateFrom} onChange={e => set({ dateFrom: e.target.value })} /></Field>
        <Field label="Last day"><input type="date" className={INPUT} disabled={pending} value={form.dateTo} onChange={e => set({ dateTo: e.target.value })} /></Field>
        {typed && (
          <>
            <Field label="Guide's price for the whole trip"><input className={INPUT} required inputMode="decimal" disabled={pending} value={form.typed} onChange={e => set({ typed: e.target.value })} /></Field>
            <Field label="Currency">
              <select className={INPUT} required disabled={pending} value={form.currency} onChange={e => set({ currency: e.target.value })}>
                <option value="">Choose</option>
                {ALLOWED_DEPOSIT_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="Client price (optional)">
          <input className={INPUT} inputMode="decimal" disabled={pending} value={form.client} placeholder={view.offer != null ? amountText(view.offer.clientCents, view.offer.currency) : 'computed'}
            onChange={e => set({ client: e.target.value })} />
        </Field>
      </div>
      {typed && <p className="mt-2 text-foreground/55">This price stays in this offer only; it is not added to the price list.</p>}
      <div className="mt-3 flex gap-2">
        <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        <Button disabled={pending} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
