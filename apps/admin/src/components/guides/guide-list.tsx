'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { GuideListItem, ShownValue } from '@fa/db/guides/overview'
import { countryCode } from '@fa/db/shared/countries'
import { GUIDE_CARD_KEYS, GUIDE_FIELDS } from '@fa/db/shared/guides/fields'
import { optionText } from '@/lib/guide-text'
import { CARD, INPUT } from '@/components/ui/controls'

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
      <div className="mt-6 grid gap-2 sm:grid-cols-[1fr_12rem_12rem]">
        <input type="search" aria-label="Search by name" placeholder="Search by name" className={INPUT} value={filters.q} onChange={e => change({ q: e.target.value })} />
        <select aria-label="Country" className={INPUT} value={filters.country} onChange={e => change({ country: e.target.value })}>
          <option value="">All countries</option>
          {countries.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Status" className={INPUT} value={filters.status} onChange={e => change({ status: e.target.value })}>
          <option value="">All statuses</option>
          {GUIDE_FIELDS.cooperation_status.options.map(s => <option key={s} value={s}>{optionText(s)}</option>)}
        </select>
      </div>

      {shown.length === 0 ? (
        <p className="mt-6 text-sm f-body text-foreground/45">No guides match.</p>
      ) : (
        <ul className={`mt-4 divide-y divide-primary/8 overflow-hidden ${CARD}`}>
          {shown.map(g => (
            <li key={g.id}>
              <Link
                href={`/guides/${g.id}`} data-guide={g.id}
                className="grid grid-cols-2 items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm f-body text-foreground transition-colors hover:bg-primary/4 lg:grid-cols-[1.4fr_1.8fr_7rem_6rem_8rem] lg:px-5"
              >
                <span className="col-span-2 min-w-0 font-semibold break-words lg:col-span-1">{g.name}</span>
                <Place country={g.country} base={g.base} />
                <span className="text-right text-foreground/55 lg:text-left">{g.status == null ? '—' : optionText(g.status)}</span>
                <span className="text-foreground/55">{g.confirmed}/{GUIDE_CARD_KEYS.length} ✓</span>
                <span className={`text-right ${g.waiting > 0 ? 'font-semibold' : 'text-foreground/45'}`}>{g.waiting} to confirm</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** "NZ · Taupō"; what nobody confirmed yet is grey and says so. */
function Place({ country, base }: { country: ShownValue | null; base: ShownValue | null }) {
  const open = [country?.confirmed === false ? 'country' : null, base?.confirmed === false ? 'base' : null].filter(Boolean)
  const tone = (value: ShownValue) => (value.confirmed ? '' : 'text-foreground/35')
  return (
    <span className="min-w-0 break-words">
      {country == null && base == null && '—'}
      {country != null && <span className={tone(country)}>{country.values.map(c => countryCode(c) ?? c).join(' / ')}</span>}
      {country != null && base != null && ' · '}
      {base != null && <span className={tone(base)}>{base.values.join(' / ')}</span>}
      {open.length > 0 && <span className="text-xs text-foreground/35"> ({open.length === 1 ? `${open[0]} ` : ''}unconfirmed)</span>}
    </span>
  )
}
