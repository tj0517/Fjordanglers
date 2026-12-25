'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import type { FixedFee, OneOffCost } from '@fa/core/money/rules'
import { priceToText } from '@fa/db/shared/guides/price-form'
import { addFixedFee, addOneOffCost, changeFixedFee, removeOneOffCost, switchOffFixedFee } from '@/actions/money'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { ROW, ROWS } from '@/components/ui/table'
import { amountText, dayText, monthYear } from '@/lib/money-text'
import type { SaveResult } from '@/lib/save-result'
import { useSave } from '@/lib/use-save'

const NOTE = 'text-[12.5px] text-muted'
const LINE = 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1'
const pln = (cents: number) => amountText({ cents, currency: 'PLN' })

/** A small form that opens under a row or a list; closes once saved. */
function SmallForm({ label, submit, onDone, children }: { label: string; submit: (form: FormData) => Promise<SaveResult>; onDone: () => void; children: (pending: boolean) => ReactNode }) {
  const { run, error, pending } = useSave()
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    run(() => submit(form), result => { if (result.ok) onDone() })
  }
  return (
    <form onSubmit={send} aria-label={label} className="flex w-full flex-col gap-3 py-1">
      {children(pending)}
      <div className="flex gap-2">
        <Button type="submit" tone="primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        <Button disabled={pending} onClick={onDone}>Cancel</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

function Field({ label, ...input }: { label: string } & React.ComponentProps<'input'>) {
  return <label className="block min-w-0"><span className={SMALL_LABEL}>{label}</span><input required {...input} className={INPUT} /></label>
}

const CYCLE: Record<string, string> = { monthly: 'a month', yearly: 'a year', one_time: 'once' }

export function FixedFees({ fees, today }: { fees: FixedFee[]; today: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const thisMonth = today.slice(0, 7)
  const close = () => setOpen(null)
  return (
    <div className={ROWS} data-section="fixed-fees">
      {fees.map(fee => (
        <div key={fee.id} className={ROW} data-fee={fee.name}>
          <div className={LINE}>
            <span className="min-w-0 break-words font-semibold">{fee.name}</span>
            <span className="whitespace-nowrap">{pln(fee.plnCents)} {CYCLE[fee.cycle]}</span>
          </div>
          <div className={LINE}>
            <span className={NOTE}>{fee.firstMonth == null ? 'Its months are not set yet, so it is not in the costs.' : `since ${monthYear(fee.firstMonth)}`}</span>
            {fee.active && fee.firstMonth != null && open == null && (
              <span className="flex gap-2">
                <Button size="sm" onClick={() => setOpen(`amount ${fee.id}`)}>Change amount</Button>
                <Button size="sm" onClick={() => setOpen(`off ${fee.id}`)}>Switch off</Button>
              </span>
            )}
          </div>
          {open === `amount ${fee.id}` && (
            <SmallForm label={`New amount of ${fee.name}`} onDone={close} submit={form => changeFixedFee({ id: fee.id, amount: String(form.get('amount')) })}>
              {pending => <><Field name="amount" label="New amount, PLN" inputMode="decimal" defaultValue={priceToText(fee.plnCents)} disabled={pending} />
                <p className={NOTE}>Counts from {monthYear(thisMonth)}. Earlier months keep the old amount.</p></>}
            </SmallForm>
          )}
          {open === `off ${fee.id}` && (
            <SmallForm label={`Switch off ${fee.name}`} onDone={close} submit={form => switchOffFixedFee({ id: fee.id, lastMonth: String(form.get('lastMonth')) })}>
              {pending => <Field name="lastMonth" label="Last month that counts" type="month" min={fee.firstMonth?.slice(0, 7)} max={thisMonth} defaultValue={thisMonth} disabled={pending} />}
            </SmallForm>
          )}
        </div>
      ))}
      <div className={ROW}>
        {open === 'add'
          ? (
            <SmallForm label="New fixed fee" onDone={close} submit={form => addFixedFee({ name: String(form.get('name')), amount: String(form.get('amount')), firstMonth: String(form.get('firstMonth')) })}>
              {pending => <><Field name="name" label="Name" maxLength={120} disabled={pending} />
                <Field name="amount" label="Amount a month, PLN" inputMode="decimal" disabled={pending} />
                <Field name="firstMonth" label="First month" type="month" defaultValue={thisMonth} disabled={pending} /></>}
            </SmallForm>
          )
          : <span><Button size="sm" onClick={() => setOpen('add')}>Add a fixed fee</Button></span>}
      </div>
    </div>
  )
}

export function OneOffCosts({ costs, today }: { costs: OneOffCost[]; today: string }) {
  const [adding, setAdding] = useState(false)
  const { run, error, pending } = useSave()
  return (
    <div className={ROWS} data-section="one-off">
      {costs.map(cost => (
        <div key={cost.id} className={ROW} data-one-off={cost.name}>
          <div className={LINE}>
            <span className="min-w-0 break-words font-semibold">{cost.name}</span>
            <span className="whitespace-nowrap">{pln(cost.plnCents)}</span>
          </div>
          <div className={LINE}>
            <span className={NOTE}>{dayText(cost.day, today.slice(0, 4))}</span>
            <Button size="sm" disabled={pending} onClick={() => { if (window.confirm(`Remove "${cost.name}"?`)) run(() => removeOneOffCost({ id: cost.id }), () => {}) }}>Remove</Button>
          </div>
        </div>
      ))}
      <div className={ROW}>
        <ErrorText>{error}</ErrorText>
        {adding
          ? (
            <SmallForm label="New one-off cost" onDone={() => setAdding(false)} submit={form => addOneOffCost({ name: String(form.get('name')), amount: String(form.get('amount')), day: String(form.get('day')) })}>
              {busy => <><Field name="name" label="Name" maxLength={120} disabled={busy} />
                <Field name="amount" label="Amount, PLN" inputMode="decimal" disabled={busy} />
                <Field name="day" label="Day" type="date" max={today} defaultValue={today} disabled={busy} /></>}
            </SmallForm>
          )
          : <span><Button size="sm" onClick={() => setAdding(true)}>Add a one-off cost</Button></span>}
      </div>
    </div>
  )
}
