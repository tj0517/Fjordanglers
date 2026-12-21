import type { InquiryCard } from '@fa/core/inquiries/card'
import { dateText, dayOf, momentText, silenceTexts, tripText } from '@/lib/inquiry-list'
import { HandedOver } from './handed-over'
import { PhaseControl } from './phase-control'
import { ReturnDate } from './return-date'

/** Who it is, what trip, the phase, and what can be done with it. Nothing unknown leaves a trace. */
export function CardHeader({ card, now }: { card: InquiryCard; now: number }) {
  const trip = tripText(card)
  const { handedOver, postponedUntil } = card
  const today = dayOf(now)
  const silence = silenceTexts(card.silence)
  return (
    <header className="mt-1 gap-x-8 lg:grid lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 text-sm f-body text-foreground">
        <h1 className="text-foreground text-3xl font-bold f-display break-words">{card.name}</h1>
        <p className="mt-2 break-words">{[card.email, card.phone].filter(Boolean).join(' · ')}</p>
        {trip !== '' && <p className="mt-1 text-foreground/55">{trip}</p>}
        {silence.length > 0 && <p className="mt-1 text-foreground/55">{silence.join(' · ')}</p>}
      </div>
      <div className="mt-4 space-y-3 lg:mt-2">
        <PhaseControl inquiryId={card.id} status={card.status} phase={card.phase} next={card.next} depositPaid={card.depositPaid} today={today} />
        {postponedUntil != null && (
          <ReturnDate inquiryId={card.id} until={postponedUntil} text={dateText(postponedUntil, today)} clientWrote={card.clientWrote} today={today} />
        )}
        {(card.phase === 'paid' || handedOver != null) && (
          <HandedOver inquiryId={card.id} done={handedOver == null ? null : [handedOver.by, momentText(handedOver.at, now)].filter(Boolean).join(', ')} />
        )}
      </div>
    </header>
  )
}
