'use client'

/**
 * One named season calendar of a hub (FA-7.12): its name, months and species tiles; "Make default"
 * and "Delete". Before any change it says which pages it changes. The refusals are the server's
 * (tj 2026-12-16): the default cannot be unset or deleted, nor the hub's only calendar, nor a calendar
 * a page chose — the buttons stay, so the reason is shown where the admin looks.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FieldLabel, RED, TextInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import type { FieldErrors, FormValue } from '@fa/db/shared/landing/editor'
import { LandingEditorProvider, type LibraryPhoto } from './editor-context'
import { SchemaObjectFields, type JsonSchema } from './schema-fields'
import { useCms } from './cms-context'

type PageUse = { id: string; label: string; path: string | null }

function PageLinks({ pages }: { pages: PageUse[] }) {
  const { links } = useCms()
  return (
    <ul className="mt-1 list-disc pl-5">
      {pages.map(p => <li key={p.id}><Link href={`${links.pages}/${p.id}`} className="underline">{p.label}</Link></li>)}
    </ul>
  )
}

export function SeasonCalendarEditor({
  id,
  hubSlug,
  supabaseUrl,
  schema,
  library,
  isDefault,
  hubCalendarCount,
  drawnBy,
  chosenBy,
  pagesWithoutChoice,
  initial,
}: {
  id: string
  hubSlug: string
  supabaseUrl: string
  schema: JsonSchema
  library: LibraryPhoto[]
  isDefault: boolean
  hubCalendarCount: number
  /** Every page drawing it now: those that chose it, and for the default those that chose none. */
  drawnBy: PageUse[]
  chosenBy: PageUse[]
  /** The hub's pages that chose no calendar — what "Make default" changes. */
  pagesWithoutChoice: PageUse[]
  initial: { name: string; content: { [key: string]: FormValue } }
}) {
  const { actions: { deleteSeasonCalendar, saveSeasonCalendar, setDefaultSeasonCalendar }, links } = useCms()
  const router = useRouter()
  const [name, setName] = useState(initial.name)
  const [content, setContent] = useState(initial.content)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmDefault, setConfirmDefault] = useState(false)
  const [isPending, run] = useLockedAction()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    setFormError(null)
    run(async () => {
      const r = await saveSeasonCalendar(id, { name, content })
      if (!r.success) {
        setErrors(r.fieldErrors ?? {})
        setFormError(r.error)
        return
      }
      setErrors({})
      setMessage(r.changed ? 'Saved. Every page drawing this calendar shows the change now.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  function makeDefault() {
    setMessage(null)
    setFormError(null)
    run(async () => {
      const r = await setDefaultSeasonCalendar(id, true)
      setConfirmDefault(false)
      if (!r.success) {
        setFormError(r.error)
        return
      }
      setMessage(`“${initial.name}” is now the default of /${hubSlug}.`)
      router.refresh()
    })
  }

  function unsetDefault() {
    setMessage(null)
    setFormError(null)
    run(async () => {
      const r = await setDefaultSeasonCalendar(id, false)
      if (!r.success) setFormError(r.error)
    })
  }

  function remove() {
    if (!window.confirm(`Delete the calendar “${initial.name}” of /${hubSlug}?`)) return
    setMessage(null)
    setFormError(null)
    run(async () => {
      const r = await deleteSeasonCalendar(id)
      if (!r.success) {
        setFormError(r.error)
        return
      }
      router.push(`${links.pages}/shared`)
    })
  }

  return (
    <LandingEditorProvider hubSlug={hubSlug} supabaseUrl={supabaseUrl} library={library}>
      <form onSubmit={submit} className="flex flex-col gap-8" data-testid="season-calendar-editor">
        <div className="max-w-md">
          <FieldLabel htmlFor="calendar-name" required>Name in the panel</FieldLabel>
          <TextInput id="calendar-name" value={name} onChange={e => setName(e.target.value)} maxLength={60} invalid={errors.name != null} />
          {errors.name != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.name}</p>}
        </div>

        <SchemaObjectFields schema={schema} value={content} onChange={setContent} path="content" errors={errors} />

        <div data-testid="calendar-impact" className="rounded-2xl px-4 py-3 text-sm f-body" style={{ background: 'rgba(230,126,80,0.1)', color: '#0A2E4D' }}>
          {drawnBy.length === 0
            ? <p>No page draws this calendar — saving changes no page.</p>
            : <><p className="font-semibold">Saving changes {drawnBy.length === 1 ? '1 page' : `${drawnBy.length} pages`}:</p><PageLinks pages={drawnBy} /></>}
        </div>

        {formError != null && (
          <div role="alert" data-testid="calendar-form-error" className="text-sm f-body px-4 py-3 rounded-2xl" style={{ background: 'rgba(179,38,30,0.08)', color: RED }}>
            <p>{formError}</p>
            {Object.keys(errors).length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs">
                {Object.entries(errors).map(([k, m]) => <li key={k}><code>{k.replace(/^content\./, '')}</code>: {m}</li>)}
              </ul>
            )}
          </div>
        )}
        {message != null && <p role="status" className="text-sm f-body" style={{ color: '#1F6B3A' }}>{message}</p>}

        <div className="flex items-center gap-3 flex-wrap">
          <button type="submit" disabled={isPending} className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40" style={{ background: '#0A2E4D', color: '#F8FAFB' }}>
            {isPending ? 'Saving…' : 'Save calendar'}
          </button>
          {isDefault
            ? <button type="button" disabled={isPending} onClick={unsetDefault} className="px-4 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40" style={{ border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D' }}>Unset default</button>
            : <button type="button" disabled={isPending} onClick={() => setConfirmDefault(true)} className="px-4 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40" style={{ border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D' }}>Make default…</button>}
          <button type="button" disabled={isPending} onClick={remove} className="px-4 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40" style={{ border: '1.5px solid rgba(179,38,30,0.35)', color: RED }}>
            Delete
          </button>
          <Link href={`${links.pages}/shared`} className="text-sm f-body underline" style={{ color: 'rgba(10,46,77,0.55)' }}>Back to shared</Link>
        </div>

        {confirmDefault && (
          <div data-testid="default-impact" className="rounded-2xl px-4 py-3 text-sm f-body flex flex-col gap-3" style={{ border: '1.5px solid #E67E50', color: '#0A2E4D' }}>
            {pagesWithoutChoice.length === 0
              ? <p>No page of /{hubSlug} draws the default now — making this the default changes no page today.</p>
              : <div><p className="font-semibold">Making “{initial.name}” the default changes {pagesWithoutChoice.length === 1 ? '1 page' : `${pagesWithoutChoice.length} pages`} — those that chose no calendar:</p><PageLinks pages={pagesWithoutChoice} /></div>}
            {chosenBy.length > 0 && <p className="text-xs">Pages that chose a calendar keep theirs.</p>}
            <div className="flex gap-3">
              <button type="button" disabled={isPending} onClick={makeDefault} className="px-4 py-2 rounded-xl text-sm font-semibold f-body disabled:opacity-40" style={{ background: '#0A2E4D', color: '#F8FAFB' }}>Make it the default</button>
              <button type="button" disabled={isPending} onClick={() => setConfirmDefault(false)} className="px-4 py-2 rounded-xl text-sm f-body underline">Cancel</button>
            </div>
          </div>
        )}
        {hubCalendarCount <= 1 && <p className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>The hub’s only calendar: it cannot be deleted.</p>}
      </form>
    </LandingEditorProvider>
  )
}
