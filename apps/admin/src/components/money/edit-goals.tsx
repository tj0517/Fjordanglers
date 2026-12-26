'use client'

import { useEffect, useRef, type FormEvent } from 'react'
import { Link } from '@/components/ui/link'
import { useRouter } from 'next/navigation'
import type { Goals } from '@fa/core/money/screens'
import { priceToText } from '@fa/db/shared/guides/price-form'
import { saveGoals } from '@/actions/money'
import { Button, buttonClass, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { useSave } from '@/lib/use-save'

/** The goals of this year, typed by the owner. An empty field: no such goal. */
export function EditGoals({ year, goals, open }: { year: number; goals: Goals; open: boolean }) {
  const router = useRouter()
  const { run, error, pending } = useSave()
  const form = useRef<HTMLFormElement>(null)
  // The form stands at the end of the screen.
  useEffect(() => { if (open) form.current?.scrollIntoView({ block: 'nearest' }) }, [open])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const typed = new FormData(event.currentTarget)
    const text = (name: string) => String(typed.get(name) ?? '').trim()
    const whole = (name: string) => (text(name) === '' ? null : Number(text(name)))
    run(() => saveGoals({ year, earned: text('earned'), bookingsPerMonth: whole('bookings'), adsMaxPercent: whole('ads') }), result => { if (result.ok) router.push('/week') })
  }

  if (!open) return <Link href="/week?edit=goals" scroll={false} className={buttonClass()}>Edit goals</Link>
  return (
    <form ref={form} onSubmit={submit} aria-label={`Goals for ${year}`} className="flex w-full scroll-mb-6 flex-col gap-3 lg:w-80">
      <label><span className={SMALL_LABEL}>Earned in {year}, €</span>
        <input name="earned" autoFocus inputMode="decimal" className={INPUT} disabled={pending} defaultValue={goals.earnedEurCents == null ? '' : priceToText(goals.earnedEurCents)} /></label>
      <label><span className={SMALL_LABEL}>Bookings in a month</span>
        <input name="bookings" type="number" min={1} step={1} className={INPUT} disabled={pending} defaultValue={goals.bookingsPerMonth ?? ''} /></label>
      <label><span className={SMALL_LABEL}>Ads, at most % of earnings</span>
        <input name="ads" type="number" min={1} max={100} step={1} className={INPUT} disabled={pending} defaultValue={goals.adsMaxPercent ?? ''} /></label>
      <div className="flex gap-2">
        <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        <Link href="/week" scroll={false} className={buttonClass()}>Cancel</Link>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
