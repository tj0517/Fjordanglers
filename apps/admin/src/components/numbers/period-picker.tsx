'use client'

import { useState } from 'react'
import { PERIOD_PRESETS, type PeriodKey } from '@fa/core/numbers/period'
import { Button, INPUT } from '../guides/ui'

/**
 * Stripe-style: a preset, or a custom range. Plain GET forms: the address keeps the choice and the
 * server recomputes the page.
 */
export function PeriodPicker({ value, from, to }: { value: PeriodKey; from: string | null; to: string }) {
  const [custom, setCustom] = useState(value === 'custom')

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action="/numbers" method="get">
        <select
          name="period" aria-label="Period" className={`${INPUT} w-auto`} value={custom ? 'custom' : value}
          onChange={e => {
            if (e.target.value === 'custom') return setCustom(true)
            setCustom(false)
            e.target.form?.requestSubmit()
          }}
        >
          {PERIOD_PRESETS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          <option value="custom">Custom range</option>
        </select>
      </form>
      {custom && (
        <form action="/numbers" method="get" className="flex flex-wrap items-center gap-2">
          <input type="date" name="from" aria-label="From" className={`${INPUT} w-auto`} defaultValue={from ?? to} required />
          <span className="text-sm f-body text-foreground/45">–</span>
          <input type="date" name="to" aria-label="To" className={`${INPUT} w-auto`} defaultValue={to} required />
          <Button type="submit" tone="primary">Apply</Button>
        </form>
      )}
    </div>
  )
}
