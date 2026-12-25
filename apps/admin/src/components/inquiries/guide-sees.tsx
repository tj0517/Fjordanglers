'use client'

import { useState, type ReactNode } from 'react'
import type { GuideRequestChoices } from '@fa/core/guide-requests/choices'
import { guideAmountText, MISSING_LABELS } from '@fa/core/inquiries/client-ready'
import type { ClientReady } from '@fa/core/inquiries/client-ready-read'
import { tripDatesText } from '@fa/core/offers/text'
import { Button, CARD, EYEBROW } from '@/components/ui/controls'
import { AmountForm, DatesForm, GuideForm, VoucherForm, type ReadyForm } from './client-ready-forms'
import { Mark } from './missing-marks'

type Open = ReadyForm | 'line'

/** On the card, on top of the Offer tab (FA-A.34): what the guide sees about a paid client, and what is still missing. */
export function GuideSees({ ready, choices }: { ready: ClientReady; choices: GuideRequestChoices | null }) {
  const [open, setOpen] = useState<Open | null>(null)
  const { guide, dates, noDates, amount, missing } = ready
  const close = () => setOpen(null)
  const button = (form: Open, label: string, disabled = false, title?: string) =>
    <Button size="sm" disabled={disabled} title={title} onClick={() => setOpen(form)}>{label}</Button>

  return (
    <section aria-label="Guide sees this client" className={`${CARD} mb-6 p-5 text-[13.5px] text-primary`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className={EYEBROW}>Guide sees this client</h2>
        <p data-visible={missing.length === 0}>
          {missing.length > 0 || guide == null
            ? <Mark>{`Not yet: ${missing.map(item => MISSING_LABELS[item].toLowerCase()).join(', ')}`}</Mark>
            : guide.hasAccount ? `Visible to ${guide.name}` : `Visible once ${guide.name} has an account`}
        </p>
      </div>
      <dl className="flex flex-col gap-3">
        <Row label="Guide"
          form={open === 'guide' && choices != null && <GuideForm ready={ready} choices={choices} onClose={close} />}
          buttons={button('guide', guide == null ? 'Choose guide' : 'Change', choices == null, choices == null ? 'The guides could not be loaded' : undefined)}>
          {guide?.name ?? <span className="text-muted">not assigned</span>}
        </Row>
        <Row label="Dates"
          form={open === 'dates' ? <DatesForm ready={ready} onClose={close} /> : open === 'voucher' && <VoucherForm inquiryId={ready.inquiryId} onClose={close} />}
          buttons={dates != null ? button('dates', 'Change dates') : <>{button('dates', 'Set dates')}{!noDates && button('voucher', 'No dates: voucher')}</>}>
          {dates != null ? tripDatesText(dates.start, dates.end)
            : noDates ? 'No dates · voucher'
            : <span className="text-muted">not confirmed{ready.askedDates != null && ` · client asked for “${ready.askedDates}”`}</span>}
        </Row>
        <Row label="Amount"
          form={(open === 'amount' || open === 'line') && <AmountForm ready={ready} addLine={open === 'line'} onClose={close} />}
          buttons={button('amount', amount == null ? 'Set amount' : 'Edit', guide == null, guide == null ? 'Choose the guide first' : undefined)}>
          {amount != null ? guideAmountText(amount.cents, amount.currency) : <span className="text-muted">not set</span>}
        </Row>
        {amount != null && open !== 'amount' && open !== 'line' && (
          <div className="sm:pl-24">
            {amount.lines.length > 0 && (
              <ul aria-label="Lines of the amount" className="mb-2 max-w-[360px]">
                {amount.lines.map((line, i) => (
                  <li key={i} className="flex justify-between gap-4 py-0.5">
                    <span className="min-w-0 break-words">{line.name}</span>
                    <span className="tabular-nums">{guideAmountText(line.cents, amount.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
            {button('line', '+ Add line')}
          </div>
        )}
      </dl>
    </section>
  )
}

/** One fact with its buttons; an open form takes their place. */
function Row({ label, children, buttons, form }: { label: string; children: ReactNode; buttons: ReactNode; form: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <dt className="text-muted sm:w-20 sm:shrink-0 sm:py-1">{label}</dt>
      <dd className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="min-w-0 break-words sm:py-1">{children}</span>
          {!form && <span className="flex flex-wrap gap-2">{buttons}</span>}
        </div>
        {form && <div className="mt-2">{form}</div>}
      </dd>
    </div>
  )
}
