'use client'

import { useState } from 'react'
import type { GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { readGuideAmount, type GuideAmount } from '@fa/core/inquiries/client-ready'
import type { ClientReady } from '@fa/core/inquiries/client-ready-read'
import { ALLOWED_DEPOSIT_CURRENCIES, isDepositCurrency, type DepositCurrency } from '@fa/core/inquiries/deposit'
import { priceToText } from '@fa/db/shared/guides/price-form'
import { changeDates, confirmDates } from '@/actions/care'
import { allowWithoutDates, chooseGuide, saveGuideAmount } from '@/actions/client-ready'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import type { DatesResult } from '@/lib/save-result'
import { useSave } from '@/lib/use-save'
import { GuideOptions } from './guide-options'
import { NotifyDates } from './notify-dates'

// The forms of "Guide sees this client" (FA-A.34): on the card and in a row of the list alike.

export type ReadyForm = 'guide' | 'dates' | 'voucher' | 'amount'

interface Props {
  ready:   ClientReady
  onClose: () => void
}

const NARROW = INPUT.replace('w-full', 'w-auto')
const ACTIONS = 'flex flex-wrap items-center gap-2'

function SaveOrCancel({ pending, disabled = false, label = 'Save', onClose }: { pending: boolean; disabled?: boolean; label?: string; onClose: () => void }) {
  return (
    <>
      <Button tone="primary" type="submit" disabled={pending || disabled}>{pending ? 'Saving…' : label}</Button>
      <Button disabled={pending} onClick={onClose}>Cancel</Button>
    </>
  )
}

export function GuideForm({ ready, choices, onClose }: Props & { choices: GuideRequestChoices }) {
  const [guideId, setGuideId] = useState(ready.guide?.id ?? '')
  const { run, error, pending } = useSave()
  return (
    <form aria-label="Choose guide" onSubmit={(e) => {
      e.preventDefault()
      run(() => chooseGuide({ inquiryId: ready.inquiryId, guideId, assignmentNo: ready.assignmentNo }), (r) => { if (r.ok) onClose() })
    }}>
      <div className={ACTIONS}>
        <select aria-label="Guide" required className={`${INPUT} sm:w-72`} disabled={pending} value={guideId} onChange={e => setGuideId(e.target.value)}>
          <GuideOptions guides={choices.guides} />
        </select>
        <SaveOrCancel pending={pending} disabled={guideId === '' || guideId === ready.guide?.id} onClose={onClose} />
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

/** The first time as on "Opieka"; confirmed dates are changed here, and then it asks about telling the guide (FA-A.38). */
export function DatesForm({ ready, onClose }: Props) {
  const { inquiryId, dates } = ready
  const [start, setStart] = useState((dates ?? ready.datesPrefill)?.start ?? '')
  const [end, setEnd] = useState((dates ?? ready.datesPrefill)?.end ?? '')
  const [ask, setAsk] = useState<{ reason: string | null } | null>(null)
  const { run, error, pending } = useSave()
  if (ask != null) return <NotifyDates inquiryId={inquiryId} reason={ask.reason} onClose={onClose} />
  return (
    <form aria-label={dates == null ? 'Set dates' : 'Change dates'} onSubmit={(e) => {
      e.preventDefault()
      run<DatesResult>(() => (dates == null ? confirmDates({ inquiryId, start, end }) : changeDates({ inquiryId, from: dates, to: { start, end } })), (r) => {
        if ('ask' in r) setAsk(r.ask)
        else if (r.ok) onClose()
      })
    }}>
      <div className={ACTIONS}>
        <input type="date" required aria-label="First day" className={NARROW} value={start} max={end || undefined} disabled={pending} onChange={e => setStart(e.target.value)} />
        <input type="date" required aria-label="Last day" className={NARROW} value={end} min={start || undefined} disabled={pending} onChange={e => setEnd(e.target.value)} />
        <SaveOrCancel pending={pending} disabled={start === '' || end === '' || (start === dates?.start && end === dates.end)} onClose={onClose} />
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

export function VoucherForm({ inquiryId, onClose }: { inquiryId: string; onClose: () => void }) {
  const { run, error, pending } = useSave()
  return (
    <form aria-label="No dates: voucher" onSubmit={(e) => {
      e.preventDefault()
      run(() => allowWithoutDates({ inquiryId }), (r) => { if (r.ok) onClose() })
    }}>
      <p className="mb-2">Show this client to the guide without dates? It is saved that you allowed it.</p>
      <div className={ACTIONS}><SaveOrCancel pending={pending} label="Yes, no dates" onClose={onClose} /></div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

interface AmountFields {
  amount:   string
  currency: DepositCurrency | ''
  lines:    { name: string; amount: string }[]
}

const EMPTY_LINE = { name: '', amount: '' }

function fieldsOf(amount: GuideAmount | null, addLine: boolean): AmountFields {
  const lines = (amount?.lines ?? []).map(l => ({ name: l.name, amount: priceToText(l.cents) }))
  return {
    amount:   amount == null ? '' : priceToText(amount.cents),
    currency: amount != null && isDepositCurrency(amount.currency) ? amount.currency : '',
    lines:    addLine ? [...lines, EMPTY_LINE] : lines,
  }
}

/** Filled with a suggestion until a person saves it. `addLine`: opened by "+ Add line". */
export function AmountForm({ ready, addLine = false, onClose }: Props & { addLine?: boolean }) {
  const [form, setForm] = useState(() => fieldsOf(ready.amountPrefill, addLine))
  const [refused, setRefused] = useState<string | null>(null)
  const { run, error, pending } = useSave()
  const change = (next: Partial<AmountFields>) => { setForm({ ...form, ...next }); setRefused(null) }
  const changeLine = (index: number, next: Partial<AmountFields['lines'][number]>) =>
    change({ lines: form.lines.map((line, i) => (i === index ? { ...line, ...next } : line)) })

  function save() {
    const { currency } = form
    if (currency === '') { setRefused('Choose the currency.'); return }
    // The server reads the same text again; here only so that the person sees it at once.
    const read = readGuideAmount({ ...form, currency })
    if (!read.ok) { setRefused(read.message); return }
    run(() => saveGuideAmount({ inquiryId: ready.inquiryId, assignmentNo: ready.assignmentNo, ...form }), (r) => { if (r.ok) onClose() })
  }

  return (
    <form aria-label="Set amount" noValidate className="max-w-[460px]" onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="flex gap-2">
        <input aria-label="Amount for the guide" inputMode="decimal" className={INPUT} disabled={pending} value={form.amount} onChange={e => change({ amount: e.target.value })} />
        <select aria-label="Currency" className={NARROW} disabled={pending} value={form.currency} onChange={e => change({ currency: ALLOWED_DEPOSIT_CURRENCIES.find(c => c === e.target.value) ?? '' })}>
          <option value="">Currency</option>
          {ALLOWED_DEPOSIT_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {form.lines.map((line, i) => (
        <div key={i} className="mt-2 flex flex-wrap gap-2 sm:flex-nowrap">
          <input aria-label={`Line ${i + 1}: name`} placeholder="Guiding, 4 days" maxLength={120} className={INPUT} disabled={pending} value={line.name} onChange={e => changeLine(i, { name: e.target.value })} />
          <input aria-label={`Line ${i + 1}: amount`} inputMode="decimal" className={`${NARROW} min-w-0 flex-1 sm:w-28 sm:flex-none`} disabled={pending} value={line.amount} onChange={e => changeLine(i, { amount: e.target.value })} />
          <Button aria-label={`Remove line ${i + 1}`} disabled={pending} onClick={() => change({ lines: form.lines.filter((_, j) => j !== i) })}>Remove</Button>
        </div>
      ))}
      <ErrorText>{refused ?? error}</ErrorText>
      <div className={`mt-2 ${ACTIONS}`}>
        <Button disabled={pending || form.lines.length >= 20} onClick={() => change({ lines: [...form.lines, EMPTY_LINE] })}>+ Add line</Button>
        <SaveOrCancel pending={pending} onClose={onClose} />
      </div>
    </form>
  )
}
