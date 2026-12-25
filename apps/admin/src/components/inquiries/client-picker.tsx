'use client'

import { useState } from 'react'
import type { ClientChoice } from '@fa/core/inquiries/conversation-import'
import type { InquiryListItem } from '@fa/core/inquiries/list'
import { Button, INPUT } from '@/components/ui/controls'
import { phaseText } from '@/lib/inquiry-list'

/** "Anna Example · Iceland · Waiting guide" */
export const clientText = ({ name, country, phase }: Pick<ClientChoice, 'name' | 'country' | 'phase'>) => [name, country, phase].filter(Boolean).join(' · ')

const SHOWN = 8

interface Props {
  /** Those the conversation may belong to. */
  choices:   ClientChoice[]
  inquiries: InquiryListItem[]
  disabled:  boolean
  onPick:    (client: ClientChoice) => void
}

/** Whose conversation it is, when a person has to say so (FA-A.37): the ones that fit, or any other by name or e-mail. */
export function ClientPicker({ choices, inquiries, disabled, onPick }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const found = q === '' ? [] : inquiries
    .filter(i => i.name.toLowerCase().includes(q) || (i.email ?? '').toLowerCase().includes(q)).slice(0, SHOWN)
    .map((i): ClientChoice => ({ id: i.id, name: i.name, country: i.country, phase: phaseText(i.phase), contact: i.email ?? '' }))
  const shown = q === '' ? choices : found
  return (
    <div className="flex flex-col gap-2">
      <input type="search" aria-label="Find a client by name or e-mail" placeholder="Find a client by name or e-mail" className={`${INPUT} lg:w-80`} value={query} disabled={disabled} onChange={e => setQuery(e.target.value)} />
      {shown.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Clients">
          {shown.map(client => (
            <li key={client.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button size="sm" disabled={disabled} onClick={() => onPick(client)} aria-label={`Choose ${clientText(client)}`}>Choose</Button>
              <span className="min-w-0 break-words">{clientText(client)}{client.contact !== '' && <span className="text-muted"> · {client.contact}</span>}</span>
            </li>
          ))}
        </ul>
      )}
      {q !== '' && found.length === 0 && <p className="text-muted">No client found.</p>}
    </div>
  )
}
