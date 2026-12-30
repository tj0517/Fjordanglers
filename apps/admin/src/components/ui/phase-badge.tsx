import { STATUS_LABELS } from '@fa/core/inquiries/state'

/** Full class names, so that Tailwind finds them. Postponed and Cancelled are grey: not a step of the funnel. */
const LOOK: Record<string, { wash: string; dot: string }> = {
  new:              { wash: 'bg-phase-new-wash',        dot: 'bg-phase-new' },
  qualifying:       { wash: 'bg-phase-collecting-wash', dot: 'bg-phase-collecting' },
  waiting_guide:    { wash: 'bg-phase-guide-wash',      dot: 'bg-phase-guide' },
  offer_presented:  { wash: 'bg-phase-offer-wash',      dot: 'bg-phase-offer' },
  awaiting_payment: { wash: 'bg-phase-payment-wash',    dot: 'bg-phase-payment' },
  paid:             { wash: 'bg-phase-paid-wash',       dot: 'bg-phase-paid' },
  completed:        { wash: 'bg-line-soft',             dot: 'bg-subtle' },
  lost:             { wash: 'bg-phase-lost-wash',       dot: 'bg-phase-lost' },
}
const GREY = { wash: 'bg-wash', dot: 'bg-faint' }

/** The colour of a phase, for a dot. */
export const phaseDot = (phase: string) => (LOOK[phase] ?? GREY).dot

/** The phase of an inquiry, in its colour, with its name. */
export function PhaseBadge({ phase }: { phase: string }) {
  const { wash } = LOOK[phase] ?? GREY
  return (
    <span data-phase={phase} className={`inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-[4px] px-2 text-xs font-medium text-primary ${wash}`}>
      <i aria-hidden className={`size-2 flex-none rounded-full ${phaseDot(phase)}`} />
      {(STATUS_LABELS as Record<string, string>)[phase] ?? phase}
    </span>
  )
}
