'use client'

import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { FileText, Mail, MessageSquare } from 'lucide-react'
import type { InquiryListItem, InquiryListMessage } from '@fa/core/inquiries/list'
import { STATUS_LABELS, STATUSES } from '@fa/core/inquiries/state'
import { countryCode } from '@fa/db/shared/countries'
import { CARD, INPUT, buttonClass } from '@/components/guides/ui'
import { activityText, addressOf, countriesOf, dateText, dayOf, filterInquiries, phaseText, readFilters, type InquiryFilters } from '@/lib/inquiry-list'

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

  const { open, postponed, closed } = filterInquiries(inquiries, filters)
  const rows = (items: InquiryListItem[]) => (
    <ul className={`divide-y divide-primary/8 overflow-hidden ${CARD}`}>
      {items.map(item => <Row key={item.id} item={item} now={now} />)}
    </ul>
  )

  return (
    <>
      <div className="mt-6 grid gap-2 sm:grid-cols-[1fr_12rem_12rem_auto]">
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
      </div>

      {open.length + postponed.length + closed.length === 0 ? (
        <p className="mt-6 text-sm f-body text-foreground/45">No inquiries</p>
      ) : (
        <div className="mt-4 space-y-4">
          {open.length > 0 && <section aria-label="Open inquiries">{rows(open)}</section>}
          <Collapsed title={`Postponed (${postponed.length})`} note={postponed.some(i => i.clientWrote) ? 'client wrote' : null}>
            {postponed.length > 0 && rows(postponed)}
          </Collapsed>
          <Collapsed title={`Closed (${closed.length})`} note={null}>
            {closed.length > 0 && rows(closed)}
          </Collapsed>
        </div>
      )}
    </>
  )
}

function Collapsed({ title, note, children }: { title: string; note: string | null; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none py-1 text-sm f-body font-semibold text-foreground [&::-webkit-details-marker]:hidden">
        {title}
        {note != null && <span className="font-normal"> · {note}</span>}
        <span aria-hidden className="ml-1.5 inline-block text-foreground/45 transition-transform group-open:rotate-90">▸</span>
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}

function Row({ item, now }: { item: InquiryListItem; now: number }) {
  const trip = [
    item.country == null ? null : countryCode(item.country) ?? item.country,
    item.partySize == null ? null : `${item.partySize} ${item.partySize === 1 ? 'angler' : 'anglers'}`,
    item.tripLength,
  ].filter(fact => fact != null)

  return (
    <li data-inquiry={item.id} className="px-4 py-3 text-sm f-body text-foreground lg:px-5">
      <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 lg:grid-cols-[1fr_1.2fr_14rem_6rem]">
        <span className="min-w-0 font-semibold break-words">{item.name}</span>
        <span className="col-span-2 row-start-2 min-w-0 break-words text-foreground/55 empty:hidden lg:col-span-1 lg:row-start-auto">{trip.join(' · ')}</span>
        <span className="col-span-2 row-start-3 lg:col-span-1 lg:col-start-3 lg:row-start-auto">
          {phaseText(item.phase)}
          {item.postponedUntil != null && <span className="text-foreground/55"> · <span className="whitespace-nowrap">returns {dateText(item.postponedUntil, dayOf(now))}</span></span>}
          {item.clientWrote && <span> · <span className="font-semibold whitespace-nowrap">client wrote</span></span>}
        </span>
        <time dateTime={item.lastActivityAt} className="col-start-2 row-start-1 text-right text-foreground/55 lg:col-start-4">{activityText(item.lastActivityAt, now)}</time>
      </div>
      {item.lastMessage != null && <LastMessage message={item.lastMessage} />}
      {item.summary != null && <p className="mt-1 break-words text-foreground/55">{item.summary}</p>}
    </li>
  )
}

const AUTHORS: Record<InquiryListMessage['from'], string> = { client: 'Client', us: 'You', 'us-to-guide': 'You to guide', guide: 'Guide' }
const CHANNELS: Record<InquiryListMessage['channel'], { label: string; icon: ReactNode }> = {
  email:     { label: 'Email',        icon: <Mail size={13} /> },
  whatsapp:  { label: 'WhatsApp',     icon: <MessageSquare size={13} /> },
  instagram: { label: 'Instagram',    icon: <span className="text-[11px] leading-none font-bold">IG</span> },
  form:      { label: 'Inquiry form', icon: <FileText size={13} /> },
}

function LastMessage({ message }: { message: InquiryListMessage }) {
  const { label, icon } = CHANNELS[message.channel]
  return (
    <p className="mt-1 flex min-w-0 gap-1.5">
      <span role="img" aria-label={label} title={label} className="flex h-5 flex-shrink-0 items-center text-foreground/45">{icon}</span>
      <span className="line-clamp-2 min-w-0 break-words lg:line-clamp-1">{AUTHORS[message.from]}: “{message.text}”</span>
    </p>
  )
}
