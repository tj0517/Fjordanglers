'use client'

/**
 * One water of the water map, in /admin/pages/<id>/waters/<waterId> (FA-7.05): the name shown on the
 * map and its card, a short description, photos (the page's library, O-41 — new ones are uploaded
 * into this page's folder) and the guides who fish it. One water is one row for every page that
 * shows it: a save changes them all, and the form says which.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Counter, FieldLabel, Hint, RED, TextArea, TextInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import type { FieldErrors } from '@fa/db/shared/landing/editor'
import { WATER_DESCRIPTION_MAX, WATER_GUIDES_MAX, WATER_NAME_MAX, WATER_PHOTOS_MAX } from '@fa/db/shared/map/water'
import { useLandingEditor } from './editor-context'
import { PhotoField, type PhotoValue } from './photo-field'
import { useCms } from './cms-context'

type Values = { name: string; description: string; photos: (PhotoValue | null)[]; guideIds: string[] }

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

export function MapWaterForm({ waterId, initial, alsoOn }: { waterId: string; initial: Values; alsoOn: string[] }) {
  const { actions: { saveMapWater } } = useCms()
  const router = useRouter()
  const { pageId, refOptions } = useLandingEditor()
  const [values, setValues] = useState<Values>(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()
  const set = <K extends keyof Values>(key: K, v: Values[K]) => setValues(prev => ({ ...prev, [key]: v }))

  // A guide set before who is no longer active stays listed, so a save can take them off.
  const known = new Set(refOptions.guides.map(g => g.id))
  const guideOptions = [...refOptions.guides, ...values.guideIds.filter(id => !known.has(id)).map(id => ({ id, label: 'Not active or hidden — untick to remove' }))]

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setMessage(null)
    setFormError(null)
    const missing = values.photos.findIndex(p => p == null)
    if (missing >= 0) {
      setErrors({ [`photos.${missing}`]: 'Upload or choose a photo here, or remove this slot.' })
      return
    }
    run(async () => {
      if (pageId == null) return
      const result = await saveMapWater(pageId, waterId, { ...values, photos: values.photos.filter((p): p is PhotoValue => p != null) })
      if (!result.success) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.error)
        return
      }
      setErrors({})
      setMessage(result.changed ? 'Saved. The map and the cards show the change now.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" data-testid="map-water-form">
      {alsoOn.length > 0 && (
        <p className="text-sm f-body px-4 py-3 rounded-2xl" style={{ background: 'rgba(230,126,80,0.1)', color: '#0A2E4D' }}>
          This water is also on {alsoOn.join(', ')} — a save changes it there too.
        </p>
      )}

      <div>
        <FieldLabel htmlFor="water-name" required>Name on the map</FieldLabel>
        <TextInput id="water-name" value={values.name} invalid={errors.name != null} onChange={e => set('name', e.target.value)} />
        <Counter id="water-name-count" value={values.name} max={WATER_NAME_MAX} />
        <Hint>e.g. “West Rangá” for Ytri-Rangá.</Hint>
        {errors.name != null && <p className="mt-1 text-xs f-body" data-field-error style={{ color: RED }}>{errors.name}</p>}
      </div>

      <div>
        <FieldLabel htmlFor="water-description">Short description</FieldLabel>
        <TextArea id="water-description" rows={4} value={values.description} invalid={errors.description != null} onChange={e => set('description', e.target.value)} />
        <Counter id="water-description-count" value={values.description} max={WATER_DESCRIPTION_MAX} />
        <Hint>Empty = the card shows no description.</Hint>
        {errors.description != null && <p className="mt-1 text-xs f-body" data-field-error style={{ color: RED }}>{errors.description}</p>}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="block text-xs font-semibold uppercase tracking-[0.16em] mb-2 f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>
          Guides who fish it
        </legend>
        {guideOptions.length === 0 && <Hint>No active guides.</Hint>}
        {guideOptions.map(g => {
          const checked = values.guideIds.includes(g.id)
          const i = values.guideIds.indexOf(g.id)
          return (
            <label key={g.id} className="flex items-center gap-2 text-sm f-body" style={{ color: '#0A2E4D' }}>
              <input
                type="checkbox"
                checked={checked}
                disabled={!checked && values.guideIds.length >= WATER_GUIDES_MAX}
                onChange={() => set('guideIds', checked ? values.guideIds.filter(id => id !== g.id) : [...values.guideIds, g.id])}
              />
              {g.label}
              {i >= 0 && errors[`guideIds.${i}`] != null && <span className="text-xs" style={{ color: RED }}>{errors[`guideIds.${i}`]}</span>}
            </label>
          )
        })}
        <Hint>“Your guides” shows this water under each of them; the card lists them by first name.</Hint>
        {errors.guideIds != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.guideIds}</p>}
      </fieldset>

      <div data-testid="water-photos">
        <div className="flex items-baseline justify-between gap-3">
          <FieldLabel>Photos</FieldLabel>
          <span className="text-xs f-body tabular-nums" style={{ color: 'rgba(10,46,77,0.45)' }}>{values.photos.length} / {WATER_PHOTOS_MAX}</span>
        </div>
        <Hint>The first photo tops the card; up to three more are shown small. Every photo needs alt text.</Hint>
        <ol className="flex flex-col gap-4 mt-3">
          {values.photos.map((p, i) => (
            <li key={p?.path ?? `empty-${i}`}>
              <PhotoField
                label={i === 0 ? 'Photo 1 (top of the card)' : `Photo ${i + 1}`}
                value={p}
                onChange={v => set('photos', values.photos.map((x, idx) => (idx === i ? v : x)))}
                onRemove={() => set('photos', values.photos.filter((_, idx) => idx !== i))}
                errors={errors}
                errorKey={`photos.${i}`}
              />
            </li>
          ))}
        </ol>
        <button
          type="button"
          className={`${smallButton} mt-3`}
          style={smallButtonStyle}
          disabled={values.photos.length >= WATER_PHOTOS_MAX}
          onClick={() => set('photos', [...values.photos, null])}
        >
          Add photo
        </button>
        {errors.photos != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{errors.photos}</p>}
      </div>

      {formError != null && (
        <p role="alert" data-testid="form-error" className="text-sm f-body px-4 py-3 rounded-2xl" style={{ background: 'rgba(179,38,30,0.08)', color: RED }}>
          {formError}
        </p>
      )}
      {message != null && <p role="status" className="text-sm f-body" style={{ color: '#1F6B3A' }}>{message}</p>}

      <div>
        <button
          type="submit"
          disabled={isPending}
          className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40"
          style={{ background: '#0A2E4D', color: '#F8FAFB' }}
        >
          {isPending ? 'Saving…' : 'Save water'}
        </button>
      </div>
    </form>
  )
}
