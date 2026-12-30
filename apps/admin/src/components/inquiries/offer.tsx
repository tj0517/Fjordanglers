'use client'

import { startTransition, useState } from 'react'
import type { CardOfferView, LinkTerms, OfferFacts } from '@fa/core/offers/card-offer'
import { amountText, itemText, tripDatesText } from '@fa/core/offers/text'
import { ALLOWED_DEPOSIT_CURRENCIES } from '@fa/core/inquiries/deposit'
import { createLink, draftOffer, saveOffer } from '@/actions/offers'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'
import { Tile } from '@/components/ui/tile'
import { useSave } from '@/lib/use-save'
import { LinkStep } from './offer-link'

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

/** Nothing the price depends on is changed: the amounts, also those set by hand, stay as they are (FA-A.46). */
const keepsPrice = (form: Form, offer: CardOfferView['offer']) =>
  offer?.guideCents != null && form.guideId === offer.guideId && form.entryId === (offer.entryId ?? TYPED)
  && Number(form.anglers) === offer.anglers && Number(form.days) === offer.days && (form.entryId !== TYPED || form.currency === offer.currency)

/** What an edit of the dates alone would leave as it is, and what the price list gives now (FA-A.46). */
function keptText(offer: NonNullable<CardOfferView['offer']>, kept: NonNullable<CardOfferView['kept']>, clientTyped: boolean): string {
  const said = (client: number | null, guide: number | null, currency: string) =>
    [client != null && `client price ${amountText(client, currency)}`, guide != null && `to the guide ${amountText(guide, currency)}`].filter(Boolean).join(', ')
  return `Saved amounts are kept: ${said(clientTyped ? null : offer.clientCents, offer.guideCents, offer.currency)}. ${kept.listed == null
    ? 'The price list no longer has this item for this trip.'
    : `The price list now gives: ${said(kept.listed.clientCents, kept.listed.guideCents, kept.listed.currency)}.`}`
}

/** The offer of the inquiry: draft it from the conversation, check it, change it (FA-A.26), and confirm the payment link before it is created (FA-A.46). */
export function Offer({ inquiryId, view, trip }: Props) {
  const { offer } = view
  const [form, setForm] = useState<Form | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [link, setLink] = useState<{ url: string; warning: string | null } | null>(null)
  const [linking, setLinking] = useState(false)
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
      else if (result.ok) { setForm(null) }
      else if (result.reason === 'open') { setNote(result.message); setForm(formOf(view, trip, result.facts)) }
      else { setError(result.message) }
    } finally {
      setBusy(null)
    }
  }

  async function makeLink(terms: LinkTerms) {
    if (offer == null) return
    setError(null); setCopied(false); setBusy('link')
    const result = await createLink({ inquiryId, offerId: offer.id, terms }).catch(() => null)
    // Together with the refreshed card: a step opened again right away starts from what was just saved.
    startTransition(() => {
      if (result == null) setError('It is not known whether the link was created. Reload the page before trying again.')
      else if (result.ok) { setLink({ url: result.url, warning: result.warning }); setLinking(false) }
      else { setError(result.message); if (result.reason === 'stale') setLinking(false) }
      setBusy(null)
    })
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
    })
  }

  const working = pending || busy != null
  const summary = offer != null && (
    <p className="min-w-0 break-words">
      <span className="text-muted">Guide:</span> <span className="font-semibold">{offer.guideName ?? 'not chosen'}</span> · {itemText(offer.label, offer.days, offer.entryDays)}
      {offer.anglers != null && <> · {offer.anglers} {offer.anglers === 1 ? 'angler' : 'anglers'}</>}
      {tripDatesText(offer.dateFrom, offer.dateTo) != null && <> · {tripDatesText(offer.dateFrom, offer.dateTo)}</>}
    </p>
  )
  if (linking && offer?.guideCents != null && offer.depositCents != null && !view.readOnly) {
    return (
      <section aria-label="Offer" className="flex flex-col gap-4 text-primary">
        <LinkStep offer={{ ...offer, guideCents: offer.guideCents, depositCents: offer.depositCents }} view={view} summary={summary} pending={busy === 'link'}
          onConfirm={terms => void makeLink(terms)} onCancel={() => { setError(null); setLinking(false) }} />
        <ErrorText>{error}</ErrorText>
      </section>
    )
  }
  return (
    <section aria-label="Offer" className="flex flex-col gap-4 text-primary">
      {form == null && (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {summary || <p className="text-muted">No offer yet.</p>}
          {!view.readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void draft()} disabled={working}>{busy === 'draft' ? 'Reading the conversation…' : 'Draft offer'}</Button>
              {offer != null && (
                <>
                  <Button onClick={() => { setError(null); setNote(null); setForm(formOf(view, trip)) }} disabled={working}>Edit</Button>
                  <Button tone="accent" onClick={() => { setError(null); setLinking(true) }} disabled={working || view.linkBlock != null}
                    title={view.linkBlock ?? undefined}>{shownLink == null ? 'Create Link' : 'Change Link'}</Button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {offer != null && form == null && (
        <>
          {view.readOnly && <p className="text-muted">The deposit is paid: the offer is read-only.</p>}
          {!view.readOnly && view.linkBlock != null && offer.depositCents != null && (
            <p className="text-muted lg:text-right">{view.linkBlock}</p>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
            <Tile label="Client price" value={amountText(offer.clientCents, offer.currency)} />
            {offer.depositCents != null && <Tile label="Deposit" value={amountText(offer.depositCents, offer.currency)} />}
            {offer.guideCents != null && <Tile label="To the guide" value={amountText(offer.guideCents, offer.currency)} />}
          </div>
          {shownLink != null && !view.readOnly && (
            <div className="flex max-w-[760px] items-center gap-2">
              <input aria-label="Payment link" readOnly value={shownLink} className={INPUT} onFocus={e => e.target.select()} />
              <Button onClick={() => { void navigator.clipboard.writeText(shownLink).then(() => setCopied(true), () => setError('Copy failed. Select the link and copy it.')) }}>
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          )}
          {link?.warning != null && !view.readOnly && <p className="text-muted">{link.warning}</p>}
        </>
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

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <label className={`block min-w-0 ${wide ? 'col-span-2' : ''}`}><span className={SMALL_LABEL}>{label}</span>{children}</label>
}

function OfferForm({ form, view, note, pending, onChange, onSave, onCancel }: {
  form: Form; view: CardOfferView; note: string | null; pending: boolean
  onChange: (form: Form) => void; onSave: () => void; onCancel: () => void
}) {
  const entries = view.choices.entries.filter(e => e.guideId === form.guideId)
  const typed = form.entryId === TYPED
  // The offer's own item, when it was withdrawn or corrected since: without it the form could not be saved at all.
  const gone = view.offer?.entryId != null && form.guideId === view.offer.guideId && !entries.some(e => e.id === view.offer?.entryId) ? view.offer : null
  const keeps = note == null && keepsPrice(form, view.offer)
  const set = (patch: Partial<Form>) => onChange({ ...form, ...patch })
  return (
    <form className={`${CARD} flex max-w-[760px] flex-col gap-4 p-5 text-[13.5px]`} onSubmit={e => { e.preventDefault(); onSave() }}>
      <h2 className={SECTION_TITLE}>Offer</h2>
      {note != null && <p className="break-words rounded-control border border-control bg-wash px-3 py-2.5">{note}</p>}
      <div className="grid grid-cols-2 items-end gap-4">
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
            {gone?.entryId != null && <option value={gone.entryId}>{gone.label} · as saved in this offer</option>}
            <option value={TYPED}>No confirmed price: type the guide&apos;s price</option>
          </select>
        </Field>
        <Field label="Anglers"><input className={INPUT} required inputMode="numeric" disabled={pending} value={form.anglers} onChange={e => set({ anglers: e.target.value })} /></Field>
        <Field label="Days"><input className={INPUT} required inputMode="numeric" disabled={pending} value={form.days} onChange={e => set({ days: e.target.value })} /></Field>
        <Field label="First day"><input type="date" className={INPUT} disabled={pending} value={form.dateFrom} onChange={e => set({ dateFrom: e.target.value })} /></Field>
        <Field label="Last day"><input type="date" className={INPUT} disabled={pending} value={form.dateTo} onChange={e => set({ dateTo: e.target.value })} /></Field>
        {typed && (
          <>
            <Field label="Guide's price for the whole trip"><input className={INPUT} required={!keeps} placeholder={keeps ? 'no change' : undefined} inputMode="decimal" disabled={pending} value={form.typed} onChange={e => set({ typed: e.target.value })} /></Field>
            <Field label="Currency">
              <select className={INPUT} required disabled={pending} value={form.currency} onChange={e => set({ currency: e.target.value })}>
                <option value="">Choose</option>
                {ALLOWED_DEPOSIT_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </>
        )}
        <Field label="Client price (optional)" wide>
          <input className={INPUT} inputMode="decimal" disabled={pending} value={form.client} placeholder={view.offer != null && keeps ? amountText(view.offer.clientCents, view.offer.currency) : 'computed'}
            onChange={e => set({ client: e.target.value })} />
        </Field>
      </div>
      {keeps && view.offer != null && view.kept != null && (
        <p data-kept className="break-words rounded-control border border-control bg-wash px-3 py-2.5">{keptText(view.offer, view.kept, form.client.trim() !== '')}</p>
      )}
      {typed && <p className="text-muted">This price stays in this offer only; it is not added to the price list.</p>}
      <div className="flex flex-wrap gap-2">
        <Button tone="accent" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        <Button disabled={pending} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
