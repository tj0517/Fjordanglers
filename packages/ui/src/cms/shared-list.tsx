'use client'

/**
 * The actions of /admin/pages/shared (FA-7.12): create a shared section (name + a type that may be
 * shared), delete an unused one, create a named season calendar of a hub. Each is checked again on
 * the server — the type list here is only what the panel offers.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FieldLabel, RED, SelectInput, TextInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import { useCms } from './cms-context'

const button = 'px-5 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40'
const buttonStyle = { background: '#0A2E4D', color: '#F8FAFB' }

export function CreateSharedSectionForm({ types }: { types: { type: string; label: string; description: string }[] }) {
  const { actions: { createSharedSection }, links } = useCms()
  const router = useRouter()
  const [name, setName] = useState('')
  const [type, setType] = useState(types[0]?.type ?? '')
  const [error, setError] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    run(async () => {
      const r = await createSharedSection({ name, type })
      if (!r.success) {
        setError(r.fieldErrors?.name ?? r.error)
        return
      }
      router.push(`${links.pages}/shared/${r.sharedSectionId}`)
    })
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-3 flex-wrap" data-testid="create-shared-section">
      <div className="min-w-[240px]">
        <FieldLabel htmlFor="shared-name" required>New shared section</FieldLabel>
        <TextInput id="shared-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. How booking works" maxLength={80} />
      </div>
      <div className="min-w-[220px]">
        <FieldLabel htmlFor="shared-type" required>Type</FieldLabel>
        <SelectInput id="shared-type" value={type} onChange={e => setType(e.target.value)}>
          {types.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
        </SelectInput>
      </div>
      <button type="submit" disabled={isPending} className={button} style={buttonStyle}>{isPending ? 'Creating…' : 'Create'}</button>
      {error != null && <p role="alert" className="w-full text-sm f-body" style={{ color: RED }}>{error}</p>}
      <p className="w-full text-xs f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
        Forms and the summary + price box are not offered: their content belongs to one page or offer.
      </p>
    </form>
  )
}

export function DeleteSharedSectionButton({ id, name }: { id: string; name: string }) {
  const { actions: { deleteSharedSection } } = useCms()
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={isPending}
        className="px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30"
        style={{ border: '1.5px solid rgba(179,38,30,0.35)', color: RED, background: '#FDFAF7' }}
        onClick={() => {
          if (!window.confirm(`Delete the shared section “${name}”? No page uses it.`)) return
          setError(null)
          run(async () => {
            const r = await deleteSharedSection(id)
            if (!r.success) setError(r.error)
            router.refresh()
          })
        }}
      >
        Delete
      </button>
      {error != null && <span role="alert" className="text-xs f-body" style={{ color: RED }}>{error}</span>}
    </span>
  )
}

export function CreateSeasonCalendarForm({ hubs }: { hubs: string[] }) {
  const { actions: { createSeasonCalendar }, links } = useCms()
  const router = useRouter()
  const [hub, setHub] = useState(hubs[0] ?? '')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    run(async () => {
      const r = await createSeasonCalendar(hub, name)
      if (!r.success) {
        setError(r.fieldErrors?.name ?? r.error)
        return
      }
      router.push(`${links.pages}/shared/calendars/${r.calendarId}`)
    })
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-3 flex-wrap" data-testid="create-season-calendar">
      <div className="min-w-[160px]">
        <FieldLabel htmlFor="calendar-hub" required>Hub</FieldLabel>
        <SelectInput id="calendar-hub" value={hub} onChange={e => setHub(e.target.value)}>
          {hubs.map(h => <option key={h} value={h}>/{h}</option>)}
        </SelectInput>
      </div>
      <div className="min-w-[240px]">
        <FieldLabel htmlFor="calendar-name" required>New calendar</FieldLabel>
        <TextInput id="calendar-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Bariloche" maxLength={60} />
      </div>
      <button type="submit" disabled={isPending} className={button} style={buttonStyle}>{isPending ? 'Creating…' : 'Create'}</button>
      {error != null && <p role="alert" className="w-full text-sm f-body" style={{ color: RED }}>{error}</p>}
      <p className="w-full text-xs f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>A hub’s first calendar becomes its default.</p>
    </form>
  )
}
