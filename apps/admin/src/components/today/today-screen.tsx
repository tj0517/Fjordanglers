import type { ReactNode } from 'react'
import { Link } from '@/components/ui/link'
import type { OfferToPrepare, Today } from '@fa/core/offers/offer-requests'
import { offerCardPath, type DeadlineGroup } from '@fa/core/offers/request-text'
import { TodayCountIs } from '@/components/panel-nav'
import { buttonClass, EYEBROW } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { EmptyState } from '@/components/ui/states'
import { ROW, ROWS } from '@/components/ui/table'
import { firstNameOf } from '@/lib/first-name'
import { dateText, dayOf, momentText } from '@/lib/inquiry-list'
import { MarkAsSent, OfferReady } from './today-actions'

const GROUPS: [DeadlineGroup, string][] = [['overdue', 'Overdue'], ['week', 'This week'], ['later', 'Later']]

interface Props {
  today: Today
  /** The owner sends the offers; everyone else of the team prepares them. */
  sends: boolean
  now:   number
}

/**
 * "Today" (FA-A.42, agreed with tj 25 Dec): what waits for the signed-in person. Their usual list is always
 * there, empty or not; the other lists only while something is on them.
 */
export function TodayScreen({ today: { day, prepare, ready, waiting }, sends, now }: Props) {
  return (
    <>
      <TodayCountIs count={prepare.length + ready.length + waiting.length} />
      <PageHeader crumbs={[['Today']]} label="FjordAnglers Admin" title="Today" />
      <PageBody className="lg:gap-8">
        {(sends || ready.length > 0) && (
          <List name="Ready to send" count={ready.length} empty="Nothing to send">
            <ul className={ROWS}>
              {ready.map(row => (
                <Item key={row.requestId} inquiryId={row.inquiryId} action={<MarkAsSent inquiryId={row.inquiryId} requestId={row.requestId} />}
                  head={<Facts client={row.client} facts={[row.country, `offer from ${firstNameOf(row.by)}, ${momentText(row.readyAt, now)}`]} />} />
              ))}
            </ul>
          </List>
        )}
        {waiting.length > 0 && (
          <List name="Waiting for an offer" count={waiting.length}>
            <ul className={ROWS}>
              {waiting.map(row => (
                <li key={row.requestId} data-inquiry={row.inquiryId} className={ROW}>
                  <p>
                    <Link href={offerCardPath(row.inquiryId)} className="font-medium underline-offset-2 hover:underline">{row.client}</Link>
                    <span className="text-muted">{[row.country, firstNameOf(row.assignee)].filter(f => f != null).map(f => ` · ${f}`)}</span>
                    <Due deadline={row.deadline} day={day} late={row.deadline < day} />
                  </p>
                </li>
              ))}
            </ul>
          </List>
        )}
        {(!sends || prepare.length > 0) && (
          <List name="Offers to prepare" count={prepare.length} empty="Nothing to prepare">
            {GROUPS.map(([group, title]) => {
              const rows = prepare.filter(r => r.group === group)
              return rows.length === 0 ? null : (
                <section key={group} aria-label={title} className="flex flex-col gap-2">
                  <h3 className={`text-[13.5px] font-semibold ${group === 'overdue' ? 'text-danger' : 'text-primary'}`}>{title}</h3>
                  <ul className={ROWS}>{rows.map(row => <ToPrepare key={row.requestId} row={row} day={day} />)}</ul>
                </section>
              )
            })}
          </List>
        )}
      </PageBody>
    </>
  )
}

function ToPrepare({ row, day }: { row: OfferToPrepare; day: string }) {
  return (
    <Item inquiryId={row.inquiryId} action={<OfferReady inquiryId={row.inquiryId} requestId={row.requestId} hasFile={row.hasFile} />}
      head={(
        <>
          <Facts client={row.client} facts={[row.country, row.dates, row.anglers == null ? null : `${row.anglers} ${row.anglers === 1 ? 'angler' : 'anglers'}`]} />
          <Due deadline={row.deadline} day={day} late={row.group === 'overdue'} days={row.daysLate} />
        </>
      )}>
      <p className="whitespace-pre-line break-words">{[row.wants == null ? null : /[.!?]$/.test(row.wants) ? row.wants : `${row.wants}.`, `Budget: ${row.budget ?? 'not known'}.`].filter(t => t != null).join(' ')}</p>
      {row.clientWroteAgain != null && <p className="font-medium">Client wrote again {dateText(dayOf(Date.parse(row.clientWroteAgain)), day)}</p>}
    </Item>
  )
}

const Facts = ({ client, facts }: { client: string; facts: (string | null)[] }) => (
  <><span className="font-medium">{client}</span><span className="text-muted">{facts.filter(f => f != null).map(f => ` · ${f}`)}</span></>
)

/** "due 23 Dec, 2 days late", red once it is late. */
function Due({ deadline, day, late, days }: { deadline: string; day: string; late: boolean; days?: number }) {
  return (
    <span className={late ? 'text-danger' : 'text-muted'}>
      {' · '}due {dateText(deadline, day)}{late && days != null && `, ${days} ${days === 1 ? 'day' : 'days'} late`}
    </span>
  )
}

/** One client: what is known on the left, "Open" and the one thing to do on the right. */
function Item({ inquiryId, head, action, children }: { inquiryId: string; head: ReactNode; action: ReactNode; children?: ReactNode }) {
  return (
    <li data-inquiry={inquiryId} className={`${ROW} lg:flex-row lg:items-start lg:justify-between lg:gap-6`}>
      <div className="flex min-w-0 flex-col gap-1"><p className="break-words">{head}</p>{children}</div>
      <div className="mt-2 flex flex-none flex-wrap items-start gap-2 lg:mt-0">
        <Link href={offerCardPath(inquiryId)} className={buttonClass()}>Open</Link>
        {action}
      </div>
    </li>
  )
}

function List({ name, count, empty, children }: { name: string; count: number; empty?: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="flex flex-col gap-3">
      <h2 className={EYEBROW}>{name} ({count})</h2>
      {count === 0 && empty != null ? <EmptyState title={empty} /> : children}
    </section>
  )
}
