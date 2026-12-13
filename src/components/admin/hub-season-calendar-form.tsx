'use client'

/**
 * The season calendar of one hub in /admin/hubs/<slug> (tj 2026-12-13): the months the picker
 * offers and the species tiles, entered once and drawn by every "Where and when" section of the
 * hub's pages. The fields are generated from the schema the pages render with (schema-fields.tsx);
 * photos upload to the hub's calendar folder (editor-context with `hubSlug`).
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { saveHubSeasonCalendar } from '@/actions/hub-season-calendar'
import { RED } from '@/components/admin/editor-fields'
import { useLockedAction } from '@/components/admin/use-locked-action'
import type { FieldErrors, FormValue } from '@/lib/landing/editor'
import { LandingEditorProvider, type LibraryPhoto } from './landing/editor-context'
import { SchemaObjectFields, type JsonSchema } from './landing/schema-fields'

export function HubSeasonCalendarForm({
  hubSlug,
  supabaseUrl,
  schema,
  initial,
  library,
  pages,
}: {
  hubSlug: string
  supabaseUrl: string
  schema: JsonSchema
  initial: { [key: string]: FormValue }
  library: LibraryPhoto[]
  /** The hub's pages that draw the calendar (a `where_when` section), as paths. */
  pages: string[]
}) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    setFormError(null)
    run(async () => {
      const result = await saveHubSeasonCalendar(hubSlug, content)
      if (!result.success) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.error)
        return
      }
      setErrors({})
      setMessage(result.changed ? 'Saved. Every page of the hub shows the change now.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  return (
    <LandingEditorProvider hubSlug={hubSlug} supabaseUrl={supabaseUrl} library={library}>
      <form onSubmit={submit} className="flex flex-col gap-6" data-testid="hub-season-calendar-form">
        <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.6)' }}>
          {pages.length > 0
            ? <>Shown by the “Where and when” section of: {pages.map((p, i) => <span key={p}>{i > 0 && ', '}<code>{p}</code></span>)}. Each page keeps its own heading, info cards and the month the picker opens on.</>
            : 'No page of this hub has a “Where and when” section yet.'}
        </p>

        <SchemaObjectFields schema={schema} value={content} onChange={setContent} path="content" errors={errors} />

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

        <div>
          <button
            type="submit"
            disabled={isPending}
            className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40"
            style={{ background: '#0A2E4D', color: '#F8FAFB' }}
          >
            {isPending ? 'Saving…' : 'Save calendar'}
          </button>
        </div>
      </form>
    </LandingEditorProvider>
  )
}
