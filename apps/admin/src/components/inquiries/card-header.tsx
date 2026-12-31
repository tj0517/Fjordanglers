import type { ReactNode } from 'react'
import type { InquiryCard } from '@fa/core/inquiries/card'
import { PageHeader } from '@/components/ui/page'
import { dateText, dayOf, followUpText, momentText, quietTexts, returnedText, tripText, wentSilentTexts } from '@/lib/inquiry-list'
import { sentRequestsOf } from '@/lib/sent-requests'
import { HandedOver } from './handed-over'
import { NoFollowUp } from './no-follow-up'
import { PhaseControl } from './phase-control'
import { Refunds } from './refunds'
import { ReturnDate } from './return-date'
import { LatestRequest } from './sent-requests'
import { Summary } from './summary'

/**
 * Who it is, what trip, the phase and what can be done with it, the summary, and the tabs under them.
 * Nothing unknown leaves a trace.
 */
export function CardHeader({ card, now, back, tabs, owner = false }: { card: InquiryCard; now: number; back: string; tabs?: ReactNode; owner?: boolean }) {
  const contact = [card.email, card.phone, card.instagram == null ? null : `@${card.instagram}`].filter(Boolean).join(' · ')
  const { handedOver, postponedUntil } = card
  const { silence, due, wentSilent } = card.standing
  const today = dayOf(now)
  const trip = [tripText(card), ...quietTexts(silence, due), ...(wentSilent == null ? [] : wentSilentTexts(wentSilent, today))].filter(Boolean).join(' · ')
  const followUp = due?.kind === 'returned' ? returnedText(due, today) : followUpText(due)
  const [latestRequest] = sentRequestsOf(card.history, card.requestedDates, now)
  const showRefunds = card.refunds.length > 0 || card.refusedRefunds.length > 0 || (owner && card.refundable != null)
  return (
    <PageHeader
      crumbs={[['Inquiries', back], [card.name]]} label="Inquiry" title={<span className="break-words">{card.name}</span>}
      sub={
        <>
          <p className="break-words">{contact}</p>
          {trip !== '' && <p>{trip}</p>}
          {followUp != null && <p className="font-semibold text-primary">{followUp}</p>}
        </>
      }
      actions={
        <div className="flex w-full flex-col gap-3 lg:w-80 lg:items-end">
          <PhaseControl inquiryId={card.id} status={card.status} phase={card.phase} silent={wentSilent != null} next={card.next} depositPaid={card.depositPaid} today={today} />
          {due?.kind === 'last' && <NoFollowUp inquiryId={card.id} />}
          {postponedUntil != null && (
            <ReturnDate inquiryId={card.id} until={postponedUntil} text={dateText(postponedUntil, today)} clientWrote={card.clientWrote} today={today} />
          )}
          {(card.phase === 'paid' || handedOver != null) && (
            <HandedOver inquiryId={card.id} done={handedOver == null ? null : [handedOver.by, momentText(handedOver.at, now)].filter(Boolean).join(', ')} />
          )}
          {latestRequest != null && <LatestRequest request={latestRequest} now={now} />}
          {card.reviewLinkSentAt != null && (
            <p className="text-[13.5px] text-primary lg:text-right">Review link sent <span className="text-muted">{momentText(card.reviewLinkSentAt, now)}</span></p>
          )}
          {showRefunds && (
            <Refunds inquiryId={card.id} refunds={card.refunds} twinRefunds={card.twinRefunds} refusedRefunds={card.refusedRefunds} today={today}
              owner={owner ? { refundable: card.refundable } : null} />
          )}
        </div>
      }
      below={card.summary != null && <Summary summary={card.summary} />}
      tabs={tabs}
    />
  )
}
