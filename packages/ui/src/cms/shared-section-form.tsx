'use client'

/**
 * A shared section's name and content (FA-7.12). Before the save button it says how many pages and
 * which ones the save changes; after a save every one of them shows the change. Photos upload into
 * the section's own folder (editor-context with `sharedSectionId`). An unused section can be deleted.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FieldLabel, RED, TextInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import type { FieldErrors, FormValue } from '@fa/db/shared/landing/editor'
import { SchemaObjectFields, type JsonSchema } from './schema-fields'
import { useCms } from './cms-context'

type PageUse = { id: string; label: string; path: string | null }

export function SharedSectionForm({
  id,
  schema,
  usedOn,
  initial,
}: {
  id: string
  schema: JsonSchema
  usedOn: PageUse[]
  initial: { name: string; content: { [key: string]: FormValue } }
}) {
  const { actions: { deleteSharedSection, saveSharedSection }, links } = useCms()
  const router = useRouter()
  const [name, setName] = useState(initial.name)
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
      const result = await saveSharedSection(id, { name, content })
      if (!result.success) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.error)
        return
      }
      setErrors({})
      setMessage(result.changed
        ? `Saved. ${usedOn.length === 0 ? 'No page uses it yet.' : `${usedOn.length === 1 ? 'The page shows' : `All ${usedOn.length} pages show`} the change now.`}`
        : 'Nothing was changed.')
      router.refresh()
    })
  }

  function remove() {
    if (!window.confirm(`Delete the shared section “${initial.name}”?`)) return
    setFormError(null)
    run(async () => {
      const result = await deleteSharedSection(id)
      if (!result.success) {
        setFormError(result.error)
        return
      }
      router.push(`${links.pages}/shared`)
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" data-testid="shared-section-form">
      <div className="max-w-md">
        <FieldLabel htmlFor="shared-section-name" required>Name in the panel</FieldLabel>
        <TextInput id="shared-section-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} invalid={errors.name != null} />
        {errors.name != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.name}</p>}
      </div>

      <SchemaObjectFields schema={schema} value={content} onChange={setContent} path="content" errors={errors} />

      <div data-testid="shared-section-impact" className="rounded-2xl px-4 py-3 text-sm f-body" style={{ background: 'rgba(230,126,80,0.1)', color: '#0A2E4D' }}>
        {usedOn.length === 0 ? (
          <p>No page uses this section yet — saving changes no page. Add it on a page with “Add shared section”.</p>
        ) : (
          <>
            <p className="font-semibold">Saving changes {usedOn.length === 1 ? '1 page' : `${usedOn.length} pages`}:</p>
            <ul className="mt-1 list-disc pl-5">
              {usedOn.map(p => (
                <li key={p.id}>
                  <Link href={`${links.pages}/${p.id}`} className="underline">{p.label}</Link>
                  {p.path != null && <> · <Link href={`${p.path}/preview`} target="_blank" className="underline">preview</Link></>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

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
        <button type="submit" disabled={isPending} className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40" style={{ background: '#0A2E4D', color: '#F8FAFB' }}>
          {isPending ? 'Saving…' : usedOn.length > 1 ? `Save — changes ${usedOn.length} pages` : 'Save shared section'}
        </button>
        <button type="button" disabled={isPending} onClick={remove} className="px-4 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40" style={{ border: '1.5px solid rgba(179,38,30,0.35)', color: RED }}>
          Delete
        </button>
        <Link href={`${links.pages}/shared`} className="text-sm f-body underline" style={{ color: 'rgba(10,46,77,0.55)' }}>Back to shared</Link>
      </div>
    </form>
  )
}
