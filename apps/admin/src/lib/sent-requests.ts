/** The requests that went to guides from an inquiry, read from its event log (FA-A.46). */
import type { CardEvent } from '@fa/core/inquiries/card'
import { answerOf, requestExpired } from './inquiry-history'

export interface SentRequest {
  id:    string
  guide: string
  at:    string
  /** What happened: with WhatsApp the panel only made the request, the person sends it from their phone. */
  what:  'sent' | 'created'
  via:   string
  /** "waiting", "available 10 Feb", "declined", "suggests 12 Feb", "withdrawn", "no answer, link expired". */
  state: string
  open:  boolean
}

const VIA: Record<string, string> = { app: 'through the app', whatsapp: 'WhatsApp, to send from your phone', email: 'by e-mail' }
const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null)

/** Newest first. `events` as the card has them, oldest first; the last thing that happened to a request is its state. */
export function sentRequestsOf(events: readonly CardEvent[], dates: readonly string[], now: number): SentRequest[] {
  return events.filter(e => e.type === 'guide.request_sent').map((sent, i): SentRequest => {
    const id = text(sent.payload.request_id)
    const last = id == null ? undefined : events.findLast(e =>
      (e.type === 'guide.request_answered' || e.type === 'guide.request_withdrawn') && e.payload.request_id === id)
    const channel = text(sent.payload.channel) ?? sent.channel ?? ''
    return {
      id:    id ?? `request-${i}`,
      guide: sent.guideName ?? 'a guide',
      at:    sent.at,
      what:  channel === 'whatsapp' ? 'created' : 'sent',
      via:   VIA[channel] ?? '',
      state: last == null ? (requestExpired(sent.payload, now) ? 'no answer, link expired' : 'waiting')
        : last.type === 'guide.request_withdrawn' ? 'withdrawn'
          : answerOf(text(last.payload.answer), last.payload, dates) ?? 'answered',
      open:  last == null && !requestExpired(sent.payload, now),
    }
  }).reverse()
}
