import { dayMonth } from '@fa/core/guide-requests/text'
import { TeamLayout } from './_shared'
import { oneLine } from './format'

/** To the person who prepares an offer (FA-A.42): the client, the country, the deadline and the card. */
export interface OfferRequestedFaEmailProps {
  client:   string
  /** Null when it is not known. */
  country:  string | null
  /** YYYY-MM-DD */
  deadline: string
  /** The client's card in the panel, on the Offer tab. */
  cardUrl:  string
  assetBase?: string
}

const due = (deadline: string) => `${dayMonth(deadline)} ${deadline.slice(0, 4)}`
const who = ({ client, country }: OfferRequestedFaEmailProps) => [client, country].filter(part => part != null && part.trim() !== '').join(' · ')

/** "[Offer] Anna Example · Iceland · due 29 Dec 2026" */
export const offerRequestedFaSubject = (props: OfferRequestedFaEmailProps) => oneLine(`[Offer] ${who(props)} · due ${due(props.deadline)}`)

export function OfferRequestedFaEmail(props: OfferRequestedFaEmailProps) {
  return (
    <TeamLayout
      preview={`An offer to prepare by ${due(props.deadline)}.`}
      tag="Offer to prepare"
      tagTone="action"
      title={props.client}
      tiles={[
        { label: 'Country', value: props.country ?? 'Not known' },
        { label: 'Deadline', value: due(props.deadline) },
      ]}
      adminUrl={props.cardUrl}
      assetBase={props.assetBase}
    />
  )
}

export function offerRequestedFaText(props: OfferRequestedFaEmailProps): string {
  return [
    'Offer to prepare',
    [`Client: ${props.client}`, `Country: ${props.country ?? 'Not known'}`, `Deadline: ${due(props.deadline)}`].join('\n'),
    `Open in admin:\n${props.cardUrl}`,
  ].join('\n\n')
}
