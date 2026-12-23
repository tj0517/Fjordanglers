'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { COUNTRIES } from '@fa/db/shared/countries'
import { addLocation } from '@/actions/locations'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'

/** Adds one of the countries FA works in, or a place with its own name under a country on the list. */
export function NewLocation({ countries }: { countries: { id: string; name: string }[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  /** '' = a country, otherwise the id of the country the place is in. */
  const [under, setUnder] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, run] = useLockedAction()
  const left = COUNTRIES.filter(c => !countries.some(({ name: taken }) => taken === c))

  function start() {
    setOpen(true); setError(null); setName(''); setUnder(countries[0]?.id ?? '')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    run(async () => {
      const result = await addLocation(under === '' ? { kind: 'country', name } : { kind: 'place', countryId: under, name }).catch(() => null)
      if (result?.ok === true) router.push(`/guides/locations/${result.locationId}`)
      else setError(under === '' && name === '' ? 'Choose a country.' : result?.message ?? 'Not saved. Please try again.')
    })
  }

  if (!open) return <Button tone="accent" onClick={start}><Plus size={15} aria-hidden />New location</Button>
  return (
    <form aria-label="New location" onSubmit={submit} className="flex w-full flex-col gap-3 lg:w-auto lg:flex-row lg:flex-wrap lg:items-end">
      <label className="block lg:w-[200px]">
        <span className={SMALL_LABEL}>Type</span>
        <select className={INPUT} value={under} disabled={saving} onChange={(e) => { setUnder(e.target.value); setName(''); setError(null) }}>
          {left.length > 0 && <option value="">Country</option>}
          {countries.map(c => <option key={c.id} value={c.id}>Place in {c.name}</option>)}
        </select>
      </label>
      <label className="block lg:w-[220px]">
        <span className={SMALL_LABEL}>{under === '' ? 'Country' : 'Name'}</span>
        {under === '' ? (
          <select className={INPUT} value={name} disabled={saving} onChange={e => setName(e.target.value)}>
            <option value="">Choose…</option>
            {left.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        ) : (
          <input className={INPUT} value={name} disabled={saving} autoComplete="off" onChange={e => setName(e.target.value)} />
        )}
      </label>
      <div className="flex gap-2">
        <Button tone="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        <Button disabled={saving} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <div className="lg:w-full lg:text-right"><ErrorText>{error}</ErrorText></div>
    </form>
  )
}
