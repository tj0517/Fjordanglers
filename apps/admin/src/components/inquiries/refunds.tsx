'use client'

import { useState, type FormEvent } from 'react'
import type { InquiryCard } from '@fa/core/inquiries/card'
import { priceToText } from '@fa/db/shared/guides/price-form'
import { markRefund, takeBackRefund } from '@/actions/money'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { amountText, dayText } from '@/lib/money-text'
import { useSave } from '@/lib/use-save'

type Props = Pick<InquiryCard, 'refunds' | 'twinRefunds' | 'refusedRefunds'> & {
  inquiryId: string
  today:     string
  /** Only for the owner: what can still be refunded. Everyone else only sees the refunds. */
  owner:     { refundable: InquiryCard['refundable'] } | null
}

/** Refunds of the deposit: everyone on the team sees them, only the owner marks one or takes it back. */
export function Refunds({ inquiryId, refunds, twinRefunds, refusedRefunds, today, owner }: Props) {
  const [open, setOpen] = useState(false)
  const { run, error, setError, pending } = useSave()
  const year = today.slice(0, 4)
  const refundable = owner?.refundable ?? null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    run(() => markRefund({ inquiryId, amount: String(form.get('amount')), refundedOn: String(form.get('refundedOn')) }), result => { if (result.ok) setOpen(false) })
  }

  return (
    <div className="flex w-full flex-col gap-2 text-[13.5px] text-primary lg:items-end lg:text-right" data-section="refunds">
      {refunds.map(refund => (
        <div key={refund.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:justify-end" data-refund={refund.stripe ? 'stripe' : 'hand'}>
          <span><span className="font-semibold">Refund {amountText(refund)}</span> · {dayText(refund.on, year)} · {refund.stripe ? 'Stripe' : 'marked by hand'}</span>
          {owner != null && !refund.stripe && (
            <Button size="sm" disabled={pending} onClick={() => run(() => takeBackRefund({ inquiryId, refundId: refund.id }), () => {})}>Take back</Button>
          )}
        </div>
      ))}
      {twinRefunds.length > 0 && (
        <p role="alert" data-warning="twin" className="text-danger">
          Two identical refunds: one from Stripe, one marked by hand. Both count. If it is the same refund, take back the one marked by hand.
        </p>
      )}
      {refusedRefunds.map((refund, i) => (
        <p key={i} role="alert" data-warning="refused" className="text-danger">
          Stripe refunded {amountText(refund)} on {dayText(refund.on, year)}, but it does not fit the deposit, so it is not counted.
          {refunds.some(r => !r.stripe) && ' If you marked it by hand, take that one back and this one will count.'}
        </p>
      ))}
      {refundable != null && !open && <Button size="sm" onClick={() => setOpen(true)}>Mark a refund</Button>}
      {refundable != null && open && (
        <form onSubmit={submit} aria-label="Mark a refund" className="flex w-full flex-col gap-3 text-left">
          <p className="text-[12.5px] text-muted">Only for a refund made outside Stripe. Refunds made in Stripe appear here by themselves.</p>
          <label><span className={SMALL_LABEL}>Amount, {refundable.currency}</span>
            <input name="amount" required inputMode="decimal" className={INPUT} disabled={pending} defaultValue={priceToText(refundable.cents)} /></label>
          <label><span className={SMALL_LABEL}>Date</span>
            <input name="refundedOn" required type="date" min={refundable.paidOn} max={today} defaultValue={today} className={INPUT} disabled={pending} /></label>
          <div className="flex gap-2 lg:justify-end">
            <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
            <Button disabled={pending} onClick={() => { setError(null); setOpen(false) }}>Cancel</Button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
