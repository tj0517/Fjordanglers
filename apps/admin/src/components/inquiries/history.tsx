import type { CardEvent } from '@fa/core/inquiries/card'
import { eventText, eventWho } from '@/lib/inquiry-history'
import { momentText } from '@/lib/inquiry-list'

/** Everything the event log holds about the inquiry (tj, 2026-12-20): what, who, when. Collapsed. */
export function History({ events, now }: { events: CardEvent[]; now: number }) {
  return (
    <details className="group mt-8">
      <summary className="cursor-pointer list-none py-1 text-sm f-body font-semibold text-foreground [&::-webkit-details-marker]:hidden">
        History
        <span aria-hidden className="ml-1.5 inline-block text-foreground/45 transition-transform group-open:rotate-90">▸</span>
      </summary>
      <ol aria-label="History" className="mt-2 space-y-2 text-sm f-body text-foreground">
        {events.map((event) => {
          const { what, details } = eventText(event, now)
          const who = eventWho(event)
          return (
            <li key={event.id} data-event={event.type} className="grid gap-x-4 sm:grid-cols-[1fr_auto]">
              <span className="min-w-0 break-words">
                {what}
                {details != null && <span className="text-foreground/55"> · {details}</span>}
              </span>
              <span className="text-foreground/55 sm:text-right">
                {who != null && <>{who} · </>}<time dateTime={event.at}>{momentText(event.at, now)}</time>
              </span>
            </li>
          )
        })}
      </ol>
    </details>
  )
}
