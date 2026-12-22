'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { InquiryListItem, InquiryListMessage } from '@fa/core/inquiries/list'
import { STATUS_LABELS, STATUSES } from '@fa/core/inquiries/state'
import { CARD, INPUT, buttonClass } from '@/components/ui/controls'
import { activityText, addressOf, cardAddressOf, countriesOf, dateText, dayOf, filterInquiries, phaseText, readFilters, silenceTexts, tripText, type InquiryFilters } from '@/lib/inquiry-list'
import { AUTHORS, ChannelIcon } from './message-meta'

/** `now`: the server's clock, so the page and the browser write the same times. */
export function InquiryList({ inquiries, now }: { inquiries: InquiryListItem[]; now: number }) {
  const countries = countriesOf(inquiries)
  const address = useSearchParams()
  const [filters, setFilters] = useState(() => readFilters(address, countries))

  function change(next: Partial<InquiryFilters>) {
    const all = { ...filters, ...next }
    setFilters(all)
    window.history.replaceState(null, '', addressOf(all))
  }

  const { today, open, postponed, closed } = filterInquiries(inquiries, filters)
  const rows = (items: InquiryListItem[]) => (
    <ul className={`divide-y divide-primary/8 overflow-hidden ${CARD}`}>
      {items.map(item => <Row key={item.id} item={item} now={now} address={cardAddressOf(item.id, filters)} />)}
    </ul>
  )

  return (
    <>
      <div className="mt-6 grid gap-2 sm:grid-cols-[1fr_12rem_12rem_auto_auto]">
        <input type="search" aria-label="Search by name or e-mail" placeholder="Search by name or e-mail" className={INPUT} value={filters.q} onChange={e => change({ q: e.target.value })} />
        <select aria-label="Phase" className={INPUT} value={filters.phase} onChange={e => change({ phase: e.target.value })}>
          <option value="">All phases</option>
          {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
        <select aria-label="Country" className={INPUT} value={filters.country} onChange={e => change({ country: e.target.value })}>
          <option value="">All countries</option>
          {countries.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" aria-pressed={filters.waiting} className={buttonClass(filters.waiting ? 'primary' : 'plain')} onClick={() => change({ waiting: !filters.waiting })}>
          Waiting for us
        </button>
        <button type="button" aria-pressed={filters.unread} className={buttonClass(filters.unread ? 'primary' : 'plain')} onClick={() => change({ unread: !filters.unread })}>
          Unread
        </button>
      </div>

      {today.length + open.length + postponed.length + closed.length === 0 ? (
        <p className="mt-6 text-sm f-body text-foreground/45">No inquiries</p>
      ) : (
        <div className="mt-4 space-y-4">
          {today.length > 0 && (
            <section aria-labelledby="follow-up-today">
              <h2 id="follow-up-today" className="py-1 text-sm f-body font-semibold text-foreground">Do odezwania się dziś ({today.length})</h2>
              <div className="mt-2">{rows(today)}</div>
            </section>
          )}
          {open.length > 0 && <section aria-label="Open inquiries">{rows(open)}</section>}
          <Collapsed title={`Postponed (${postponed.length})`} notes={[postponed.some(i => i.clientWrote) && 'client wrote', postponed.some(i => i.unread) && 'unread']}>
            {postponed.length > 0 && rows(postponed)}
          </Collapsed>
          <Collapsed title={`Closed (${closed.length})`} notes={[closed.some(i => i.unread) && 'unread']}>
            {closed.length > 0 && rows(closed)}
          </Collapsed>
        </div>
      )}
    </>
  )
}

function Collapsed({ title, notes, children }: { title: string; notes: (string | false)[]; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none py-1 text-sm f-body font-semibold text-foreground [&::-webkit-details-marker]:hidden">
        {title}
        {notes.filter(note => note !== false).map(note => <span key={note} className="font-normal"> · {note}</span>)}
        <span aria-hidden className="ml-1.5 inline-block text-foreground/45 transition-transform group-open:rotate-90">▸</span>
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}

function Row({ item, now, address }: { item: InquiryListItem; now: number; address: string }) {
  return (
    <li data-inquiry={item.id}>
      <Link href={address} prefetch={false} className="block px-4 py-3 text-sm f-body text-foreground transition-colors hover:bg-primary/4 lg:px-5">
      <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 lg:grid-cols-[1fr_1.2fr_14rem_6rem]">
        <span className="min-w-0 font-semibold break-words">
          {item.unread && <span role="img" aria-label="Unread" title="Unread" className="mr-2 inline-block size-2 rounded-full bg-accent align-middle" />}
          {item.name}
        </span>
        <span className="col-span-2 row-start-2 min-w-0 break-words text-foreground/55 empty:hidden lg:col-span-1 lg:row-start-auto">{tripText(item)}</span>
        <span className="col-span-2 row-start-3 lg:col-span-1 lg:col-start-3 lg:row-start-auto">
          {phaseText(item.phase)}
          {item.postponedUntil != null && <span className="text-foreground/55"> · <span className="whitespace-nowrap">returns {dateText(item.postponedUntil, dayOf(now))}</span></span>}
          {item.clientWrote && <span> · <span className="font-semibold whitespace-nowrap">client wrote</span></span>}
          {item.followUp === 'returned' && <span> · <span className="font-semibold whitespace-nowrap">klient prosił o kontakt dziś</span></span>}
          {silenceTexts(item.silence).map(text => <span key={text} className="text-foreground/55"> · <span className="whitespace-nowrap">{text}</span></span>)}
        </span>
        <time dateTime={item.lastActivityAt} className="col-start-2 row-start-1 text-right text-foreground/55 lg:col-start-4">{activityText(item.lastActivityAt, now)}</time>
      </div>
      {item.lastMessage != null && <LastMessage message={item.lastMessage} />}
      {item.summary != null && <p className="mt-1 break-words text-foreground/55">{item.summary}</p>}
      </Link>
    </li>
  )
}

function LastMessage({ message }: { message: InquiryListMessage }) {
  return (
    <p className="mt-1 flex min-w-0 gap-1.5">
      <ChannelIcon channel={message.channel} />
      <span className="line-clamp-2 min-w-0 break-words lg:line-clamp-1">{AUTHORS[message.from]}: “{message.text}”</span>
    </p>
  )
}
