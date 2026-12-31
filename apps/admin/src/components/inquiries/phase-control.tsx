'use client'

import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { ALLOWED_DEPOSIT_CURRENCIES } from '@fa/core/inquiries/deposit'
import { LOST_REASON_CODE_KEYS, LOST_REASON_LABELS, type InquiryStatus } from '@fa/core/inquiries/state'
import { changePhase, recordDeposit } from '@/actions/inquiries'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { PhaseBadge, WENT_SILENT } from '@/components/ui/phase-badge'
import { phaseText } from '@/lib/inquiry-list'
import { useSave } from '@/lib/use-save'

interface Props {
  inquiryId:   string
  /** As stored, sent back with every save. */
  status:      string
  phase:       string
  /** Lost, because the client went silent. */
  silent:      boolean
  next:        readonly InquiryStatus[]
  depositPaid: boolean
  /** 'YYYY-MM-DD' in Warsaw. */
  today:       string
}

const EMPTY = { lostReasonCode: '', lostReason: '', postponedUntil: '', amount: '', currency: 'EUR', paidOn: '' }

/**
 * The phase, with only the moves the engine allows from it. Four of them ask something first; the rest
 * are saved at once. The server checks everything again.
 */
export function PhaseControl({ inquiryId, status, phase, silent, next, depositPaid, today }: Props) {
  const [picked, setPicked] = useState<InquiryStatus | null>(null)
  const [values, setValues] = useState(EMPTY)
  const { run, error, setError, pending } = useSave()
  const selectId = useId()

  const asks = (to: InquiryStatus) => to === 'lost' || to === 'postponed' || to === 'cancelled' || (to === 'paid' && !depositPaid)
  const set = (name: keyof typeof EMPTY) => (e: { target: { value: string } }) => setValues({ ...values, [name]: e.target.value })

  function save(to: InquiryStatus) {
    const { lostReasonCode, lostReason, postponedUntil, amount, currency, paidOn } = values
    run(
      () => to === 'paid' && !depositPaid
        ? recordDeposit({ inquiryId, from: status, amount, currency, paidOn })
        : changePhase({
            inquiryId, from: status, to,
            ...(to === 'lost' ? { lostReasonCode, lostReason } : {}),
            ...(to === 'postponed' ? { postponedUntil } : {}),
          }),
      (result) => {
        // Refused: the form stays with what was typed. Stale: the card under it is another one now.
        if (result.ok || result.reason === 'stale' || !asks(to)) setPicked(null)
        if (result.ok) setValues(EMPTY)
      },
    )
  }

  function pick(value: string) {
    const to = next.find(s => s === value) ?? null
    setError(null)
    setPicked(to)
    if (to != null && !asks(to)) save(to)
  }

  if (next.length === 0) return <p className="flex items-center gap-2 text-[13.5px] text-muted">Phase: <PhaseBadge phase={phase} silent={silent} /></p>

  const common = { disabled: pending, className: INPUT }
  return (
    <div className="flex w-full flex-col gap-3 lg:items-end">
      <div className="flex items-center gap-2">
        <label htmlFor={selectId} className="text-[13.5px] text-muted">Phase:</label>
        {/* A select cannot hold the badge: it lies over it, and the select's own text is not drawn. */}
        <div className="relative min-w-[220px] flex-1 lg:w-[210px] lg:min-w-0 lg:flex-none">
          <select {...common} id={selectId} className={`${INPUT} appearance-none text-transparent [&>option]:text-primary`} value={picked ?? phase} onChange={e => pick(e.target.value)}>
            <option value={phase}>{silent ? WENT_SILENT : phaseText(phase)}</option>
            {next.map(s => <option key={s} value={s}>{phaseText(s)}</option>)}
          </select>
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1.5 flex items-center"><PhaseBadge phase={picked ?? phase} silent={picked == null && silent} /></span>
          <ChevronDown aria-hidden size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {picked != null && asks(picked) && (
        <form className={`${CARD} w-full space-y-3 p-4`} aria-label={phaseText(picked)} onSubmit={(e) => { e.preventDefault(); save(picked) }}>
          {picked === 'lost' && (
            <>
              <Field label="Reason">
                <select {...common} required value={values.lostReasonCode} onChange={set('lostReasonCode')}>
                  <option value="">Choose…</option>
                  {LOST_REASON_CODE_KEYS.map(code => <option key={code} value={code}>{LOST_REASON_LABELS[code]}</option>)}
                </select>
              </Field>
              <Field label="Comment (optional)"><textarea {...common} rows={2} maxLength={2000} value={values.lostReason} onChange={set('lostReason')} /></Field>
            </>
          )}
          {picked === 'postponed' && (
            <Field label="Return date"><input {...common} type="date" required min={today} value={values.postponedUntil} onChange={set('postponedUntil')} /></Field>
          )}
          {picked === 'cancelled' && <p className="text-[13.5px] text-primary">Cancelled is final. It cannot be changed later.</p>}
          {picked === 'paid' && (
            <>
              <div className="grid grid-cols-[1fr_6rem] gap-2">
                <Field label="Amount"><input {...common} required inputMode="decimal" value={values.amount} onChange={set('amount')} /></Field>
                <Field label="Currency">
                  <select {...common} value={values.currency} onChange={set('currency')}>
                    {ALLOWED_DEPOSIT_CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Payment date"><input {...common} type="date" required max={today} value={values.paidOn} onChange={set('paidOn')} /></Field>
            </>
          )}
          <div className="flex gap-2">
            <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : picked === 'cancelled' ? 'Yes, cancel the inquiry' : 'Save'}</Button>
            <Button disabled={pending} onClick={() => pick('')}>{picked === 'cancelled' ? 'Back' : 'Cancel'}</Button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className={SMALL_LABEL}>{label}</span>{children}</label>
}
