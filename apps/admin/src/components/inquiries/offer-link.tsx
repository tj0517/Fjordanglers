'use client'

import { useState, type FocusEvent, type MouseEvent } from 'react'
import type { CardOfferView, LinkTerms } from '@fa/core/offers/card-offer'
import { amountsProblem, changeAmount, parseAmount } from '@fa/core/offers/price'
import { amountText } from '@fa/core/offers/text'
import { checkProductDetails, PRODUCT_DESCRIPTION_MAX, PRODUCT_NAME_MAX } from '@fa/core/stripe/product-details'
import { Button, CARD, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'

type Offer = NonNullable<CardOfferView['offer']>

const FIELDS = [['guideCents', 'To the guide'], ['depositCents', 'Deposit'], ['clientCents', 'Client price']] as const
type Field = (typeof FIELDS)[number][0]

/** A click into an amount takes the whole of it, so "1000" is typed over "987" (tj, 2026-12-30). */
const selectAll = {
  onFocus:     (e: FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
  onMouseDown: (e: MouseEvent<HTMLInputElement>) => {
    if (document.activeElement === e.currentTarget) return
    e.preventDefault()
    e.currentTarget.focus()
  },
}

interface Props {
  offer:     Offer & { guideCents: number; depositCents: number }
  view:      CardOfferView
  summary:   React.ReactNode
  pending:   boolean
  onConfirm: (terms: LinkTerms) => void
  onCancel:  () => void
}

/**
 * What a person checks before the payment link is made (FA-A.46): the three amounts, of which the
 * remaining one follows, and the text the client reads on the payment page. With an active link the same
 * step changes its text, or replaces the link when the deposit is another one.
 */
export function LinkStep({ offer, view, summary, pending, onConfirm, onCancel }: Props) {
  const { currency } = offer
  const [amounts, setAmounts] = useState(() => ({ guideCents: offer.guideCents, depositCents: offer.depositCents, clientCents: offer.clientCents }))
  /** The amount being typed, as it is typed; the other two are written from `amounts`. */
  const [typing, setTyping] = useState<{ field: Field; text: string } | null>(null)
  const [text, setText] = useState(view.linkText)
  const [seen, setSeen] = useState(offer.stamp)

  const plain = (cents: number) => amountText(cents, '').trim()
  function type(field: Field, typed: string) {
    setTyping({ field, text: typed })
    const cents = parseAmount(typed)
    if (cents != null) setAmounts(changeAmount(amounts, field, cents))
  }

  const details = checkProductDetails(text)
  const problem = typing != null && parseAmount(typing.text) == null
    ? 'Enter each amount like 1250 or 1250.50.'
    : amountsProblem(amounts, currency) ?? (details.ok ? null : `${details.error}.`)
  const active = view.linkUrl != null
  const replaces = active && (!view.linkFresh || amounts.depositCents !== offer.depositCents)
  // An attempt that saved the amounts and then failed: the refreshed offer is the one on this screen.
  if (seen !== offer.stamp && amounts.guideCents === offer.guideCents && amounts.clientCents === offer.clientCents) setSeen(offer.stamp)

  return (
    <form aria-label="Payment link" className={`${CARD} flex max-w-[760px] flex-col gap-4 p-5 text-[13.5px]`}
      onSubmit={e => { e.preventDefault(); if (problem == null) onConfirm({ seen, ...amounts, ...text }) }}>
      <h2 className={SECTION_TITLE}>Payment link</h2>
      {summary}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {FIELDS.map(([field, label]) => (
          <label key={field} className="block min-w-0">
            <span className={SMALL_LABEL}>{label}</span>
            <span className="flex items-center gap-2">
              <input className={INPUT} inputMode="decimal" disabled={pending} {...selectAll}
                value={typing?.field === field ? typing.text : plain(amounts[field])}
                onChange={e => type(field, e.target.value)}
                onBlur={() => { if (typing != null && parseAmount(typing.text) != null) setTyping(null) }} />
              <span aria-hidden className="text-muted">{currency}</span>
            </span>
          </label>
        ))}
      </div>
      <label className="block">
        <span className={SMALL_LABEL}>Product name</span>
        <input className={INPUT} maxLength={PRODUCT_NAME_MAX} disabled={pending} value={text.name} onChange={e => setText({ ...text, name: e.target.value })} />
      </label>
      <label className="block">
        <span className={SMALL_LABEL}>Description</span>
        <textarea className={`${INPUT} block min-h-20`} maxLength={PRODUCT_DESCRIPTION_MAX} disabled={pending} value={text.description} onChange={e => setText({ ...text, description: e.target.value })} />
      </label>
      {active && (
        <p className={replaces ? 'rounded-control border border-control bg-wash px-3 py-2.5' : 'text-muted'}>
          {replaces
            ? 'The deposit is different: the present link will be switched off and a new one created. Send the client the new link.'
            : 'The link keeps its address. The client sees the new name and description on the same page.'}
        </p>
      )}
      {problem != null && <p role="alert" className="text-[12.5px] text-danger">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <Button tone="accent" type="submit" disabled={pending || problem != null}>
          {pending ? (active && !replaces ? 'Saving…' : 'Creating…') : !active ? 'Create Link' : replaces ? 'Replace Link' : 'Save'}
        </Button>
        <Button disabled={pending} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}
