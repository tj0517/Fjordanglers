'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useLockedAction } from '@fa/ui/use-locked-action'
import { setLandingPageLocation } from '@/actions/pages'
import { Button, ErrorText, INPUT, SMALL_LABEL } from '@/components/ui/controls'

const NEW = 'new'

/** Where the page stands in its country's list: one already used there, a new one, or none. */
export function LocationField({ pageId, current, used }: { pageId: string; current: string | null; used: string[] }) {
  const router = useRouter()
  // '' = no location, the index of a used one, or a new one that is being typed.
  const start = current == null ? '' : String(used.indexOf(current))
  const [choice, setChoice] = useState(start)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, run] = useLockedAction()

  function save(event: FormEvent) {
    event.preventDefault()
    setError(null)
    run(async () => {
      const result = await setLandingPageLocation(pageId, choice === NEW ? typed : choice === '' ? null : used[Number(choice)] ?? null)
      if (result.success) router.refresh()
      else setError(result.error)
    })
  }

  return (
    <form onSubmit={save}>
      <label htmlFor="page-location" className={SMALL_LABEL}>Location</label>
      <div className="flex flex-wrap items-center gap-2">
        <select id="page-location" className={`${INPUT} sm:w-64`} value={choice} disabled={saving} onChange={e => setChoice(e.target.value)}>
          <option value="">No location</option>
          {used.map((location, i) => <option key={location} value={String(i)}>{location}</option>)}
          <option value={NEW}>New location…</option>
        </select>
        {choice === NEW && (
          <input aria-label="New location" className={`${INPUT} sm:w-64`} value={typed} maxLength={200} disabled={saving} autoFocus onChange={e => setTyped(e.target.value)} />
        )}
        <Button type="submit" tone="primary" disabled={saving || choice === start || (choice === NEW && typed.trim() === '')}>Save location</Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  )
}
