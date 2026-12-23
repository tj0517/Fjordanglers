'use client'

import { useState } from 'react'
import { MISSING_LABELS, type MissingItem } from '@fa/core/inquiries/client-ready'
import { openClientReady } from '@/actions/client-ready'
import { Button, ErrorText } from '@/components/ui/controls'
import { AmountForm, DatesForm, GuideForm, VoucherForm, type ReadyForm } from './client-ready-forms'

const BUTTONS: Record<MissingItem, [ReadyForm, string][]> = {
  guide:  [['guide', 'Choose guide']],
  dates:  [['dates', 'Set dates'], ['voucher', 'No dates: voucher']],
  amount: [['amount', 'Set amount']],
}

type Forms = NonNullable<Awaited<ReturnType<typeof openClientReady>>>

/** The red dot with what is missing. */
export function Mark({ children }: { children: string }) {
  return <span className="font-medium text-danger"><span aria-hidden="true">● </span>{children}</span>
}

/** On a row of the list (FA-A.34): each missing thing on its own red line, filled in right there. */
export function MissingMarks({ inquiryId, missing }: { inquiryId: string; missing: MissingItem[] }) {
  const [open, setOpen] = useState<{ form: ReadyForm; data: Forms | null } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start(form: ReadyForm) {
    setError(null); setOpen(null)
    if (form === 'voucher') { setOpen({ form, data: null }); return }
    setLoading(true)
    const data = await openClientReady(inquiryId).catch(() => null)
    setLoading(false)
    if (data == null) setError('This could not be loaded. Please try again.')
    else setOpen({ form, data })
  }

  const close = () => setOpen(null)
  return (
    <ul className="flex flex-col gap-1.5" data-missing="">
      {missing.map(item => (
        <li key={item} data-mark={item}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="lg:w-36"><Mark>{MISSING_LABELS[item]}</Mark></span>
            <span className="flex flex-wrap gap-2">
              {BUTTONS[item].map(([form, label]) => (
                <Button key={form} size="sm" onClick={() => void start(form)}
                  disabled={loading || (item === 'amount' && missing.includes('guide'))}
                  title={item === 'amount' && missing.includes('guide') ? 'Choose the guide first' : undefined}>
                  {label}
                </Button>
              ))}
            </span>
          </div>
          {open != null && BUTTONS[item].some(([form]) => form === open.form) && (
            <div className="my-2">
              {open.form === 'voucher' && <VoucherForm inquiryId={inquiryId} onClose={close} />}
              {open.data != null && open.form === 'guide' && <GuideForm ready={open.data.ready} choices={open.data.choices} onClose={close} />}
              {open.data != null && open.form === 'dates' && <DatesForm ready={open.data.ready} onClose={close} />}
              {open.data != null && open.form === 'amount' && <AmountForm ready={open.data.ready} onClose={close} />}
            </div>
          )}
        </li>
      ))}
      {error != null && <li><ErrorText>{error}</ErrorText></li>}
    </ul>
  )
}
