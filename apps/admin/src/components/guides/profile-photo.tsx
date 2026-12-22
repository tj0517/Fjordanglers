'use client'

import { useId, useState, useTransition } from 'react'
import { GUIDE_PHOTO_TYPES_TEXT } from '@fa/db/shared/guides/files'
import { uploadGuidePhoto } from '@/lib/upload-guide-photo'
import { Button, ErrorText, SMALL_LABEL } from './ui'

/** One photo of the profile: chosen from the guide's own photos, or added to them here (FA-A.33). */
export function ProfilePhoto({ guideId, label, hint, value, photos, disabled, onPick }: {
  guideId: string; label: string; hint: string; value: string | null; photos: { id: string; url: string }[]; disabled: boolean
  onPick: (url: string | null) => void
}) {
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adding, start] = useTransition()

  function add(input: HTMLInputElement) {
    const file = input.files?.[0]
    if (file == null) return
    setError(null)
    start(async () => {
      const result = await uploadGuidePhoto(guideId, file)
      input.value = ''
      if (result.ok) onPick(result.url)
      else setError(result.message)
    })
  }

  return (
    <div role="group" aria-label={label} className="text-sm f-body text-primary">
      <span className={SMALL_LABEL}>{label}</span>
      {value == null
        ? <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-primary/4 text-xs text-primary/45">No photo</div>
        // eslint-disable-next-line @next/next/no-img-element -- a thumbnail from the public bucket, any host
        : <img src={value} alt={`${label} now`} className="aspect-[4/3] w-full rounded-xl object-cover bg-primary/4" />}
      <p className="mt-1 text-xs text-primary/45">{hint}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Choose'}</Button>
        {value != null && <Button disabled={disabled} onClick={() => onPick(null)}>Remove</Button>}
      </div>
      {open && (
        <div className="mt-3">
          {photos.length > 0 && (
            <ul className="mb-3 grid grid-cols-3 gap-2" aria-label={`${label}: photos of this guide`}>
              {photos.map((p, i) => (
                <li key={p.id}>
                  <button
                    type="button" aria-label={`Photo ${i + 1}`} aria-pressed={p.url === value} disabled={disabled}
                    className={`block w-full cursor-pointer overflow-hidden rounded-lg border-2 ${p.url === value ? 'border-accent' : 'border-transparent'}`}
                    onClick={() => onPick(p.url)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
                    <img src={p.url} alt="" className="aspect-square w-full object-cover bg-primary/4" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label htmlFor={inputId} className="block text-xs text-primary/55">Add a new one ({GUIDE_PHOTO_TYPES_TEXT})</label>
          <input id={inputId} type="file" accept=".jpg,.jpeg,.png,.webp" className="mt-1 w-full text-xs" disabled={disabled || adding} onChange={e => add(e.currentTarget)} />
          {adding && <p className="mt-1 text-xs text-primary/45">Adding…</p>}
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
