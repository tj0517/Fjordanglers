'use client'

/**
 * The page's season calendar (FA-7.12): one of its hub's named calendars, or "the hub's default".
 * Saved at once; the public page follows immediately.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RED, SelectInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import { useCms } from './cms-context'

const DEFAULT = ''

export function PageCalendarChoice({
  pageId,
  hubSlug,
  options,
  chosen,
}: {
  pageId: string
  hubSlug: string
  options: { id: string; name: string; isDefault: boolean }[]
  chosen: string | null
}) {
  const { actions: { setLandingPageSeasonCalendar }, links } = useCms()
  const router = useRouter()
  const [value, setValue] = useState(chosen ?? DEFAULT)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()
  const fallback = options.find(o => o.isDefault)

  function save(next: string) {
    setValue(next)
    setError(null)
    setMessage(null)
    run(async () => {
      const r = await setLandingPageSeasonCalendar(pageId, next === DEFAULT ? null : next)
      if (!r.success) {
        setError(r.error)
        setValue(chosen ?? DEFAULT)
        return
      }
      setMessage(r.changed ? 'Saved. The page shows this calendar now.' : null)
      router.refresh()
    })
  }

  return (
    <div data-testid="page-calendar-choice" className="flex flex-col gap-2">
      <label htmlFor="page-season-calendar" className="block text-xs font-semibold uppercase tracking-[0.16em] f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>
        Season calendar
      </label>
      {options.length === 0 ? (
        <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
          /{hubSlug} has no season calendar yet — <Link href={`${links.pages}/shared`} className="underline">create one</Link>.
        </p>
      ) : (
        <SelectInput id="page-season-calendar" value={value} disabled={isPending} onChange={e => save(e.target.value)}>
          <option value={DEFAULT}>The hub’s default{fallback != null ? ` (now: ${fallback.name})` : ''}</option>
          {options.map(o => <option key={o.id} value={o.id}>{o.name}{o.isDefault ? ' — default' : ''}</option>)}
        </SelectInput>
      )}
      <p className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
        The months and species of “Where and when” and of the forms. <Link href={`${links.pages}/shared`} className="underline">Edit the calendars</Link>.
      </p>
      {error != null && <p role="alert" className="text-sm f-body" style={{ color: RED }}>{error}</p>}
      {message != null && <p role="status" className="text-sm f-body" style={{ color: '#1F6B3A' }}>{message}</p>}
    </div>
  )
}
