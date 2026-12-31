'use client'

import { useEffect, useState } from 'react'
import { Link } from '@/components/ui/link'
import { useSearchParams } from 'next/navigation'
import type { InquiryListItem, InquiryListMessage } from '@fa/core/inquiries/list'
import { STATUS_LABELS, STATUSES } from '@fa/core/inquiries/state'
import { useReadMarks } from '@/components/read-marks'
import { Button, INPUT } from '@/components/ui/controls'
import { PageBody, PageHeader } from '@/components/ui/page'
import { PhaseBadge } from '@/components/ui/phase-badge'
import { RowLink } from '@/components/ui/row-link'
import { EmptyState } from '@/components/ui/states'
import { Table, TH } from '@/components/ui/table'
import { Tabs } from '@/components/ui/tabs'
import { activityText, addressOf, cardAddressOf, countriesOf, dateText, dayOf, filterInquiries, followUpText, keptOf, LIST_TABS, quietTexts, readFilters, returnedText, tripText, wentSilentTexts, type InquiryFilters, type ListTab } from '@/lib/inquiry-list'
import { AddConversation } from './add-conversation'
import { InquiryCalendar } from './inquiry-calendar'
import { AUTHORS, ChannelIcon } from './message-meta'
import { MissingMarks } from './missing-marks'

const TAB_LABELS: Record<ListTab, string> = { today: 'Dziś', active: 'Active', waiting: 'Waiting for us', postponed: 'Postponed', silent: 'Went silent', closed: 'Closed', calendar: 'Calendar' }
/** The name of the open tab's content, for a screen reader. */
const CONTENT_LABELS: Record<ListTab, string> = { today: 'Do odezwania się dziś', active: 'Open inquiries', waiting: 'Waiting for us', postponed: 'Postponed', silent: 'Went silent', closed: 'Closed', calendar: 'Requested dates' }

/** What the quiet tabs say beside their number, as the collapsed sections did: nobody opens them without a reason. */
const NOTED: Partial<Record<(typeof LIST_TABS)[number], (rows: InquiryListItem[]) => string>> = {
  postponed: rows => [rows.some(i => i.clientWrote) && 'client wrote', rows.some(i => i.unread) && 'unread'].filter(Boolean).join(', '),
  silent:    rows => (rows.some(i => i.unread) ? 'unread' : ''),
  closed:    rows => (rows.some(i => i.unread) ? 'unread' : ''),
}

/** The head with the tabs and, under it, the open tab. `now`: the server's clock, so the page and the browser write the same times. */
export function InquiryList({ inquiries: read, now }: { inquiries: InquiryListItem[]; now: number }) {
  const inquiries = useReadMarks(read)
  const countries = countriesOf(inquiries)
  const address = useSearchParams()
  // What is open and typed lives here and is written to the address, so a reload and the way back from a card keep it.
  const [filters, setFilters] = useState(() => readFilters(address, countries))
  const { tab } = filters

  // A link here while the list stands open ("Inquiries" in the menu) starts from its address again. New rows from
  // the server do not: what is being typed may be ahead of the address this render knows (FA-A.43).
  const query = address?.toString() ?? ''
  const [seen, setSeen] = useState(query)
  const [written, setWritten] = useState<string[]>([])
  if (seen !== query) {
    setSeen(query)
    const own = written.indexOf(query)
    setWritten(written.slice(own + 1))
    if (own < 0) setFilters(readFilters(address, countries))
  }
  const write = (all: InquiryFilters) => {
    const to = addressOf(all)
    setWritten([...written, new URL(to, window.location.href).searchParams.toString()])
    return to
  }
  // Back and Forward in the browser, between the tabs opened here.
  useEffect(() => {
    const back = () => setFilters(readFilters(new URLSearchParams(window.location.search), countries))
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  })

  function change(next: Partial<InquiryFilters>) {
    const all = { ...filters, ...next }
    setFilters(all)
    window.history.replaceState(null, '', write(all))
  }
  /** A tab opens at once: every row is already here. Its own entry in the browser's history, like a link. */
  function open(key: ListTab) {
    const all = { ...filters, tab: key }
    setFilters(all)
    window.history.pushState(null, '', write(all))
  }

  const tabs = filterInquiries(inquiries, filters)
  const rows = tabs[tab]

  return (
    <>
      <PageHeader
        crumbs={[['Inquiries']]} label="FjordAnglers Admin" title="Inquiries"
        tabs={<Tabs path="/inquiries" active={tab} keep={keptOf(filters)} onPick={open} items={LIST_TABS.map(key => ({ key, label: TAB_LABELS[key], count: key === 'calendar' ? null : tabs[key].length, note: NOTED[key]?.(tabs[key]) }))} />}
      />
      <PageBody>
        <AddConversation inquiries={inquiries} now={now} />
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Search by name or e-mail" placeholder="Search by name or e-mail" className={`${INPUT} lg:w-80`} value={filters.q} onChange={e => change({ q: e.target.value })} />
          <select aria-label="Phase" className={`${INPUT} min-w-0 flex-1 lg:w-[170px] lg:flex-none`} value={filters.phase} onChange={e => change({ phase: e.target.value })}>
            <option value="">All phases</option>
            {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
          <select aria-label="Country" className={`${INPUT} min-w-0 flex-1 lg:w-[170px] lg:flex-none`} value={filters.country} onChange={e => change({ country: e.target.value })}>
            <option value="">All countries</option>
            {countries.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <Button tone={filters.unread ? 'pressed' : 'plain'} aria-pressed={filters.unread} onClick={() => change({ unread: !filters.unread })}>Unread</Button>
        </div>

        <section aria-label={CONTENT_LABELS[tab]}>
          {tab === 'calendar' ? (
            <InquiryCalendar inquiries={rows} today={dayOf(now)} day={filters.day} onDay={day => change({ day })} addressOf={id => cardAddressOf(id, filters)} />
          ) : rows.length === 0 ? <EmptyState title="No inquiries" /> : (
            <Table className="block lg:table">
              <thead className="hidden lg:table-header-group">
                <tr>
                  <th scope="col" className={`${TH} w-[15%]`}>Client</th>
                  <th scope="col" className={`${TH} w-[19%]`}>Trip</th>
                  <th scope="col" className={`${TH} w-[41%]`}>Next step</th>
                  <th scope="col" className={`${TH} w-[16%]`}>Phase</th>
                  <th scope="col" className={`${TH} w-[9%] text-right`}>Activity</th>
                </tr>
              </thead>
              <tbody className="block lg:table-row-group">
                {rows.map(item => <Row key={item.id} item={item} now={now} address={cardAddressOf(item.id, { ...filters, tab })} />)}
              </tbody>
            </Table>
          )}
        </section>
      </PageBody>
    </>
  )
}

/** On a desktop a cell of the table, on a phone a line of the row. */
const CELL = 'block min-w-0 break-words text-left lg:table-cell lg:border-b lg:border-line-soft lg:px-4 lg:py-2.5 lg:align-top'

/** The whole row opens the card, as the name's link does. */
function Row({ item, now, address }: { item: InquiryListItem; now: number; address: string }) {
  const trip = tripText(item)
  const today = dayOf(now)
  const followUp = followUpText(item.due)
  return (
    <RowLink data-inquiry={item.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line-soft px-4 py-3 transition-colors last:border-b-0 hover:bg-background lg:table-row lg:border-0 lg:p-0">
      <th scope="row" className={`${CELL} order-1 flex-1 font-semibold`}>
        <Link href={address}>
          {item.unread && <span role="img" aria-label="Unread" title="Unread" className="mr-2 inline-block size-[7px] rounded-full bg-primary align-middle" />}
          {item.name}
        </Link>
      </th>
      <td className={`${CELL} order-3 w-full text-[12.5px] text-muted empty:hidden lg:w-auto lg:text-[13.5px] lg:empty:table-cell`}>{trip === '' ? null : trip}</td>
      <td className={`${CELL} order-4 w-full empty:hidden lg:w-auto lg:empty:table-cell`}>
        {item.missing.length > 0 && <div className="mb-2 last:mb-0"><MissingMarks inquiryId={item.id} missing={item.missing} /></div>}
        {item.nextStep == null && item.lastMessage == null && item.summary == null ? null : (
          <div className="min-w-0 lg:max-w-[440px]">
            {item.nextStep != null
              ? <p className="line-clamp-2 font-medium">{item.nextStep}</p>
              : item.lastMessage != null && <LastMessage message={item.lastMessage} />}
            {item.summary != null && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted">{item.summary}</p>}
          </div>
        )}
      </td>
      <td className={`${CELL} order-5 w-full lg:w-auto`}>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted lg:mt-0 lg:flex-col lg:items-start">
          <PhaseBadge phase={item.phase} silent={item.wentSilent != null} />
          {item.postponedUntil != null && <span className="whitespace-nowrap">returns {dateText(item.postponedUntil, today)}</span>}
          {item.clientWrote && <span className="font-semibold whitespace-nowrap text-primary">client wrote</span>}
          {item.due?.kind === 'returned' && <span className="font-semibold text-primary">{returnedText(item.due, today)}</span>}
          {followUp != null && <span className="font-semibold text-primary">{followUp}</span>}
          {item.wentSilent != null && wentSilentTexts(item.wentSilent, today).map(text => <span key={text}>{text}</span>)}
          {quietTexts(item.silence, item.due).map(text => <span key={text} className="whitespace-nowrap">{text}</span>)}
        </div>
      </td>
      <td className={`${CELL} order-2 whitespace-nowrap text-[12.5px] text-muted lg:text-right lg:text-[13.5px]`}>
        <time dateTime={item.lastActivityAt}>{activityText(item.lastActivityAt, now)}</time>
      </td>
    </RowLink>
  )
}

function LastMessage({ message }: { message: InquiryListMessage }) {
  return (
    <p className="flex min-w-0 items-center gap-2 text-muted">
      <ChannelIcon channel={message.channel} />
      <span className="line-clamp-1 min-w-0 break-all">{AUTHORS[message.from]}: “{message.text}”</span>
    </p>
  )
}
