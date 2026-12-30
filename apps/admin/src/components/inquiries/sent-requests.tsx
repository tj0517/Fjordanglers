import { momentText } from '@/lib/inquiry-list'
import type { SentRequest } from '@/lib/sent-requests'

/** Who was asked, when, and what came of it (FA-A.46). */
function RequestText({ request, now }: { request: SentRequest; now: number }) {
  const { guide, what, at, via, state, open } = request
  return (
    <>
      Request {what === 'sent' ? 'sent to' : 'created for'} <span className="font-semibold">{guide}</span>{' '}
      <span className="text-muted">{[momentText(at, now), via].filter(Boolean).join(' · ')} · </span>
      <span className={open ? 'text-muted' : 'font-medium'}>{state}</span>
    </>
  )
}

/** Every request, newest first, in the Guide section. */
export function SentRequests({ requests, now }: { requests: SentRequest[]; now: number }) {
  if (requests.length === 0) return <p className="text-[13.5px] text-muted">No guide asked yet.</p>
  return (
    <ul aria-label="Requests to guides" className="flex flex-col gap-1.5 text-[13.5px] text-primary">
      {requests.map(request => <li key={request.id} className="break-words"><RequestText request={request} now={now} /></li>)}
    </ul>
  )
}

/** The latest one, in the header of the card. */
export function LatestRequest({ request, now }: { request: SentRequest; now: number }) {
  return <p data-latest-request className="break-words text-[13.5px] text-primary lg:text-right"><RequestText request={request} now={now} /></p>
}
