'use client'

import { useState, type FormEvent } from 'react'
import type { Goals } from '@fa/core/money/screens'
import { priceToText } from '@fa/db/shared/guides/price-form'
import { saveGoals } from '@/actions/money'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** The goals of this year, typed by the owner. An empty field: no such goal. */
export function EditGoals({ year, goals }: { year: number; goals: Goals }) {
  const [open, setOpen] = useState(false)
  const { run, error, setError, pending } = useSave()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    const whole = (name: string) => (text(name) === '' ? null : Number(text(name)))
    run(() => saveGoals({ year, earned: text('earned'), bookingsPerMonth: whole('bookings'), adsMaxPercent: whole('ads') }), result => { if (result.ok) setOpen(false) })
  }

  if (!open) return <Button onClick={() => setOpen(true)}>Edit goals</Button>
  return (
    <form onSubmit={submit} aria-label={`Goals for ${year}`} className="flex w-full flex-col gap-3 lg:w-80">
      <label><span className={SMALL_LABEL}>Earned in {year}, €</span>
        <input name="earned" inputMode="decimal" className={INPUT} disabled={pending} defaultValue={goals.earnedEurCents == null ? '' : priceToText(goals.earnedEurCents)} /></label>
      <label><span className={SMALL_LABEL}>Bookings in a month</span>
        <input name="bookings" type="number" min={1} step={1} className={INPUT} disabled={pending} defaultValue={goals.bookingsPerMonth ?? ''} /></label>
      <label><span className={SMALL_LABEL}>Ads, at most % of earnings</span>
        <input name="ads" type="number" min={1} max={100} step={1} className={INPUT} disabled={pending} defaultValue={goals.adsMaxPercent ?? ''} /></label>
      <div className="flex gap-2 lg:justify-end">
        <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        <Button disabled={pending} onClick={() => { setError(null); setOpen(false) }}>Cancel</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
