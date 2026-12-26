'use client'

import { useEffect, useState } from 'react'
import type { ReviewClient } from '@fa/core/inquiries/review-clients'
import { anglerCountryName } from '@fa/db/shared/angler-countries'
import { findClients } from '@/actions/reviews'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'

const WAIT_MS = 300
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' })
/** "Anna Example · Poland · trip to Iceland · wrote 3 Dec 2026": enough to tell two people of one name apart. */
const about = ({ name, country, tripCountry, since }: ReviewClient) =>
  [name, country == null ? null : anglerCountryName(country), tripCountry == null ? null : `trip to ${tripCountry}`, `wrote ${day(since)}`].filter(Boolean).join(' · ')

/** The client a review is about, found by name; the server searches and returns a handful. */
export function FindClient({ onPick }: { onPick: (client: ReviewClient) => void }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ query: string; clients: ReviewClient[]; error: string | null } | null>(null)
  const name = query.trim()
  const asks = name.length >= 2

  useEffect(() => {
    if (!asks) return
    let current = true
    const timer = setTimeout(async () => {
      const result = await findClients({ name }).catch(() => ({ ok: false as const, message: 'No connection. Try again.' }))
      if (current) setFound({ query: name, clients: result.ok ? result.clients : [], error: result.ok ? null : result.message })
    }, WAIT_MS)
    return () => { current = false; clearTimeout(timer) }
  }, [asks, name])

  const shown = asks && found?.query === name ? found : null
  return (
    <div className="flex flex-col gap-2">
      <input id="client" type="search" autoComplete="off" placeholder="Find client by name" className={INPUT} value={query} onChange={event => setQuery(event.target.value)} />
      {shown != null && shown.clients.length > 0 && (
        <ul aria-label="Clients" className="flex flex-col gap-2">
          {shown.clients.map(client => (
            <li key={client.id} className="flex items-center gap-3">
              <Button size="sm" aria-label={`Choose ${about(client)}`} onClick={() => onPick(client)}>Choose</Button>
              <span className="min-w-0 break-words text-[13.5px]">{about(client)}</span>
            </li>
          ))}
        </ul>
      )}
      {shown != null && shown.error == null && shown.clients.length === 0 && <p role="status" className="text-[12.5px] text-muted">No client found.</p>}
      <ErrorText>{shown?.error ?? null}</ErrorText>
    </div>
  )
}
