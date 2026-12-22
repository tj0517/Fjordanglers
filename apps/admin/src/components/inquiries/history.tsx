import type { CardEvent } from '@fa/core/inquiries/card'
import { Table, TH } from '@/components/ui/table'
import { closedRequestsOf, eventText, eventWho } from '@/lib/inquiry-history'
import { momentText } from '@/lib/inquiry-list'

/** On a desktop a cell of the table, on a phone a part of the row. */
const CELL = 'block min-w-0 text-left lg:table-cell lg:border-b lg:border-line-soft lg:px-4 lg:py-2.5 lg:align-top'
const QUIET = 'text-[12.5px] text-muted lg:text-[13.5px]'

/** Everything the event log holds about the inquiry (tj, 2026-12-20): what, who, when. */
export function History({ events, now, dates = [] }: { events: CardEvent[]; now: number; dates?: readonly string[] }) {
  const context = { dates, closedRequests: closedRequestsOf(events) }
  return (
    <Table aria-label="History" className="block lg:table">
      <thead className="hidden lg:table-header-group">
        <tr>
          <th scope="col" className={`${TH} w-[60%]`}>What</th>
          <th scope="col" className={`${TH} w-[22%]`}>Who</th>
          <th scope="col" className={`${TH} w-[18%] text-right`}>When</th>
        </tr>
      </thead>
      <tbody className="block lg:table-row-group">
        {events.map((event) => {
          const { what, details } = eventText(event, now, context)
          const who = eventWho(event)
          return (
            <tr key={event.id} data-event={event.type} className="flex flex-wrap gap-x-1 gap-y-1 border-b border-line-soft px-4 py-3 last:border-b-0 lg:table-row lg:border-0 lg:p-0">
              <th scope="row" className={`${CELL} w-full break-words font-normal lg:w-auto`}>
                {what}
                {details != null && <span className="text-muted"> · {details}</span>}
              </th>
              <td className={`${CELL} ${QUIET} ${who == null ? 'hidden' : "after:content-['_·'] lg:after:content-none"}`}>{who}</td>
              <td className={`${CELL} ${QUIET} whitespace-nowrap lg:text-right`}><time dateTime={event.at}>{momentText(event.at, now)}</time></td>
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}
