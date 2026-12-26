'use client'

import { useState } from 'react'
import { Link } from '@/components/ui/link'
import { useSearchParams } from 'next/navigation'
import type { GuideListItem, ShownValue } from '@fa/db/guides/overview'
import { countryCode } from '@fa/db/shared/countries'
import { GUIDE_CARD_KEYS, GUIDE_FIELDS } from '@fa/db/shared/guides/fields'
import { optionText } from '@/lib/guide-text'
import { INPUT } from '@/components/ui/controls'
import { EmptyState } from '@/components/ui/states'
import { ROWS } from '@/components/ui/table'

/** The columns on a computer: the same for the head and for every row. */
const COLUMNS = 'lg:grid-cols-[26fr_32fr_14fr_14fr_14fr]'

interface ListFilters { q: string; country: string; status: string }

export function GuideList({ guides }: { guides: GuideListItem[] }) {
  // The address keeps the filters, so coming back from a card shows the same list.
  const address = useSearchParams()
  const [filters, setFilters] = useState<ListFilters>(() => {
    const read = (name: string) => address?.get(name) ?? ''
    return { q: read('q'), country: read('country'), status: read('status') }
  })

  function change(next: Partial<ListFilters>) {
    const all = { ...filters, ...next }
    setFilters(all)
    const query = new URLSearchParams(Object.entries(all).filter(([, value]) => value !== '')).toString()
    window.history.replaceState(null, '', query === '' ? '/guides' : `/guides?${query}`)
  }

  const countries = [...new Set(guides.flatMap(g => g.country?.values ?? []))].sort()
  const q = filters.q.trim().toLowerCase()
  const shown = guides.filter(g =>
    g.name.toLowerCase().includes(q)
    && (filters.country === '' || (g.country?.values.includes(filters.country) ?? false))
    && (filters.status === '' || g.status === filters.status))

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full lg:w-80">
          <input type="search" aria-label="Search by name" placeholder="Search by name" className={INPUT} value={filters.q} onChange={e => change({ q: e.target.value })} />
        </div>
        <div className="min-w-0 flex-1 lg:w-[170px] lg:flex-none">
          <select aria-label="Country" className={INPUT} value={filters.country} onChange={e => change({ country: e.target.value })}>
            <option value="">All countries</option>
            {countries.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="min-w-0 flex-1 lg:w-[170px] lg:flex-none">
          <select aria-label="Status" className={INPUT} value={filters.status} onChange={e => change({ status: e.target.value })}>
            <option value="">All statuses</option>
            {GUIDE_FIELDS.cooperation_status.options.map(s => <option key={s} value={s}>{optionText(s)}</option>)}
          </select>
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState title="No guides match." />
      ) : (
        <div className={ROWS}>
          <div aria-hidden className={`hidden h-[34px] items-center gap-x-4 bg-background px-4 text-xs font-medium text-muted lg:grid ${COLUMNS}`}>
            <span>Name</span><span>Place</span><span>Status</span><span className="text-right">Confirmed</span><span className="text-right">To confirm</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {shown.map(g => (
              <li key={g.id}>
                <Link
                  href={`/guides/${g.id}`} data-guide={g.id}
                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-primary transition-colors hover:bg-wash lg:min-h-[41px] lg:gap-x-4 lg:py-2 ${COLUMNS}`}
                >
                  <span className="min-w-0 break-words font-semibold">{g.name}</span>
                  <span className="col-start-1 row-start-2 min-w-0 break-words text-[12.5px] lg:col-start-auto lg:row-start-auto lg:text-[13.5px]"><Place country={g.country} base={g.base} /></span>
                  <span className="col-start-2 row-start-2 justify-self-end text-[12.5px] text-muted lg:contents lg:text-[13.5px]">
                    <span className="lg:justify-self-start">
                      {g.status == null ? '—' : <span className="lg:inline-flex lg:h-[22px] lg:items-center lg:rounded-[4px] lg:border lg:border-control lg:bg-background lg:px-2 lg:text-xs lg:font-medium lg:text-primary">{optionText(g.status)}</span>}
                    </span>
                    <span className="lg:hidden"> · </span>
                    <span className="lg:text-right lg:text-muted">{g.confirmed}/{GUIDE_CARD_KEYS.length} ✓</span>
                  </span>
                  <span className={`col-start-2 row-start-1 justify-self-end text-[12.5px] lg:col-start-auto lg:row-start-auto lg:text-[13.5px] ${g.waiting > 0 ? 'font-semibold' : 'text-muted'}`}>{g.waiting} to confirm</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

/** "NZ · Taupō"; what nobody confirmed yet is grey and says so. */
function Place({ country, base }: { country: ShownValue | null; base: ShownValue | null }) {
  const open = [country?.confirmed === false ? 'country' : null, base?.confirmed === false ? 'base' : null].filter(Boolean)
  const tone = (value: ShownValue) => (value.confirmed ? '' : 'text-muted')
  return (
    <>
      {country == null && base == null && '—'}
      {country != null && <span className={tone(country)}>{country.values.map(c => countryCode(c) ?? c).join(' / ')}</span>}
      {country != null && base != null && ' · '}
      {base != null && <span className={tone(base)}>{base.values.join(' / ')}</span>}
      {open.length > 0 && <span className="text-muted"> ({open.length === 1 ? `${open[0]} ` : ''}unconfirmed)</span>}
    </>
  )
}
