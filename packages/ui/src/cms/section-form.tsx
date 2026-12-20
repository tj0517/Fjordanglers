'use client'

/**
 * One section in /admin/pages (FA-7.02): background (closed list), visible, and the content fields
 * generated from the section type's schema (schema-fields.tsx). A new section is added at the end of
 * the page; it starts hidden, so it can be checked in the preview before the public sees it.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FieldLabel, RED, SelectInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import { LANDING_BACKGROUNDS, type LandingBackground } from '@fa/db/shared/landing/page'
import type { FieldErrors, FormValue } from '@fa/db/shared/landing/editor'
import { SchemaObjectFields, type JsonSchema } from './schema-fields'
import { useCms } from './cms-context'

const BACKGROUND_LABEL: Record<LandingBackground, string> = { cream: 'Cream', grain: 'Grain (photo texture)', salmon_band: 'Salmon band' }

export function LandingSectionForm({
  pageId,
  sectionId,
  type,
  schema,
  initial,
}: {
  pageId: string
  /** Null for a new section. */
  sectionId: string | null
  type: string
  schema: JsonSchema
  initial: { background: LandingBackground; visible: boolean; content: { [key: string]: FormValue } }
}) {
  const { actions: { saveLandingSection }, links } = useCms()
  const router = useRouter()
  const [background, setBackground] = useState<LandingBackground>(initial.background)
  const [visible, setVisible] = useState(initial.visible)
  const [content, setContent] = useState(initial.content)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    setFormError(null)
    run(async () => {
      const result = await saveLandingSection(pageId, sectionId, { type, background, visible, content })
      if (!result.success) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.error)
        return
      }
      setErrors({})
      if (sectionId == null && result.sectionId != null) {
        router.push(`${links.pages}/${pageId}/sections/${result.sectionId}?added=1`)
        return
      }
      setMessage(result.changed ? 'Saved. The public page shows the change now.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" data-testid="landing-section-form">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="section-background" required>Background</FieldLabel>
          <SelectInput id="section-background" value={background} onChange={e => setBackground(e.target.value as LandingBackground)}>
            {LANDING_BACKGROUNDS.map(b => <option key={b} value={b}>{BACKGROUND_LABEL[b]}</option>)}
          </SelectInput>
          {errors.background != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.background}</p>}
        </div>
        <div className="flex items-end">
          <label className="inline-flex items-center gap-3 text-sm f-body pb-3" style={{ color: '#0A2E4D' }}>
            <input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} data-testid="section-visible" />
            Section is shown on the page
          </label>
        </div>
      </div>

      <SchemaObjectFields schema={schema} value={content} onChange={setContent} path="content" errors={errors} />

      {formError != null && (
        <div role="alert" data-testid="form-error" className="text-sm f-body px-4 py-3 rounded-2xl" style={{ background: 'rgba(179,38,30,0.08)', color: RED }}>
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
        <button
          type="submit"
          disabled={isPending}
          className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40"
          style={{ background: '#0A2E4D', color: '#F8FAFB' }}
        >
          {isPending ? 'Saving…' : sectionId == null ? 'Add section' : 'Save section'}
        </button>
        <Link href={`${links.pages}/${pageId}`} className="text-sm f-body underline" style={{ color: 'rgba(10,46,77,0.55)' }}>Back to the page</Link>
      </div>
    </form>
  )
}
