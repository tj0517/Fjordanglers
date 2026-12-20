import { inquiryRef } from '@fa/core/inquiries/ref'
import { Strong, TeamLayout, TeamNote, withBreaks } from './_shared'
import { formatTripDates, formatTripWindow } from './dates'
import { anglersLabel, oneLine } from './format'

export interface InquiryReceivedFaEmailProps {
  anglerName: string
  anglerEmail: string
  tripTitle: string
  requestedDates: string[]   // YYYY-MM-DD[]
  partySize: number
  message: string | null
  selectedOption?: string | null
  inquiryId: string
  dashboardUrl: string    // /admin/inquiries/[id]
  assetBase?: string
}

/** "[Inquiry] Iceland multi-day · William · 2 anglers · 12–16 August 2027" */
export function inquiryReceivedFaSubject(props: InquiryReceivedFaEmailProps): string {
  const parts = [props.tripTitle, props.anglerName, anglersLabel(props.partySize), formatTripWindow(props.requestedDates)]
  return oneLine(`[Inquiry] ${parts.map(part => part.trim()).filter(part => part !== '').join(' · ')}`)
}

function datesOf(props: InquiryReceivedFaEmailProps): string {
  return formatTripDates(props.requestedDates) || 'Not specified'
}

function messageOf(props: InquiryReceivedFaEmailProps): string {
  return (props.message ?? '').trim()
}

export function InquiryReceivedFaEmail(props: InquiryReceivedFaEmailProps) {
  const message = messageOf(props)
  const option = (props.selectedOption ?? '').trim()
  return (
    <TeamLayout
      preview={`New inquiry from ${props.anglerName}: ${props.tripTitle}`}
      tag="New inquiry"
      tagTone="action"
      title={`${props.anglerName} · ${props.tripTitle}`}
      meta={
        <>
          <Strong>{props.anglerEmail}</Strong>
          {option !== '' && <> · Option: <Strong>{option}</Strong></>}
        </>
      }
      tiles={[
        { label: 'Dates', value: datesOf(props) },
        { label: 'Anglers', value: String(props.partySize) },
        { label: 'Ref', value: inquiryRef(props.inquiryId) },
      ]}
      adminUrl={props.dashboardUrl}
      assetBase={props.assetBase}
    >
      {message !== '' && <TeamNote label="Message:">{withBreaks(message)}</TeamNote>}
    </TeamLayout>
  )
}

export function inquiryReceivedFaText(props: InquiryReceivedFaEmailProps): string {
  const message = messageOf(props)
  const option = (props.selectedOption ?? '').trim()
  return [
    [`New inquiry · ${inquiryRef(props.inquiryId)}`, `${props.anglerName} · ${props.tripTitle}`, props.anglerEmail, ...(option !== '' ? [`Option: ${option}`] : [])].join('\n'),
    [`Dates: ${datesOf(props)}`, `Anglers: ${props.partySize}`].join('\n'),
    ...(message !== '' ? [`Message:\n${message}`] : []),
    `Open in admin:\n${props.dashboardUrl}`,
  ].join('\n\n')
}
