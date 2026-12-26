'use client'

import { useState } from 'react'
import { PERIOD_PRESETS, type PeriodKey } from '@fa/core/numbers/period'
import { Button, INPUT } from '@/components/ui/controls'

/** The panel's input, sized to its content: the picker sits in one line beside the title. */
const FIELD = INPUT.replace('w-full', 'w-auto')

/**
 * Stripe-style: a preset, or a custom range. Plain GET forms: the address keeps the choice and the
 * server recomputes the page.
 */
export function PeriodPicker({ path, value, from, to, tab }: { path: '/numbers' | '/ads' | '/destinations'; value: PeriodKey; from: string | null; to: string; tab: string | null }) {
  const [custom, setCustom] = useState(value === 'custom')
  // The open tab travels with the form, so a new period keeps it.
  const keepTab = tab == null ? null : <input type="hidden" name="tab" value={tab} />

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={path} method="get">
        {keepTab}
        <select
          name="period" aria-label="Period" className={FIELD} value={custom ? 'custom' : value}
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
        <form action={path} method="get" className="flex flex-wrap items-center gap-2">
          {keepTab}
          <input type="date" name="from" aria-label="From" className={FIELD} defaultValue={from ?? to} required />
          <span className="text-muted">–</span>
          <input type="date" name="to" aria-label="To" className={FIELD} defaultValue={to} required />
          <Button type="submit" tone="primary">Apply</Button>
        </form>
      )}
    </div>
  )
}
