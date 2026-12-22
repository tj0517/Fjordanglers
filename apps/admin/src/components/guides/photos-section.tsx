'use client'

import { useRef, useState, useTransition } from 'react'
import { uploadToGuideStorage } from '@fa/db/guide-files-upload'
import type { PhotoUse } from '@fa/db/guides/files'
import { GUIDE_PHOTO_TYPES_TEXT } from '@fa/db/shared/guides/files'
import { deletePhoto, finishPhotoUpload, photoUses, preparePhotoUpload } from '@/actions/guide-management'
import { useSave } from '@/lib/use-save'
import { Button, CARD, ErrorText } from './ui'

export interface PhotoView { id: string; url: string }

const USE_TEXT: Record<PhotoUse['kind'], string> = {
  experience_hero:    'hero of the experience page',
  experience_gallery: 'gallery of the experience page',
  guide_avatar:       'profile photo of',
  guide_cover:        'cover photo of',
  guide_background:   'background photo of',
}

/** The words of the confirmation: where the site shows the photo now (tj, 2026-12-21: warn, then remove). */
function deleteQuestion(uses: PhotoUse[]): string {
  if (uses.length === 0) return 'Delete this photo? No page of the site uses it.'
  const list = uses.map(u => `• ${USE_TEXT[u.kind]} ${u.label}`).join('\n')
  return `The site uses this photo on:\n${list}\n\nDelete it anyway? These places will show no image until someone picks another photo.`
}

/** The guide's public photos (bucket guide-photos), offered by the page builder. */
export function PhotosSection({ guideId, photos }: { guideId: string; photos: PhotoView[] }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const save = useSave()

  function add(file: File) {
    setError(null)
    start(async () => {
      try {
        const prepared = await preparePhotoUpload({ guideId, name: file.name, size: file.size })
        if (!prepared.ok) return setError(prepared.message)
        const sent = await uploadToGuideStorage('photo', prepared.path, prepared.token, file, prepared.contentType)
        if (sent.error != null) return setError(sent.error)
        const done = await finishPhotoUpload({ guideId, path: prepared.path })
        if (!done.ok) return setError(done.message)
      } catch {
        setError('Not saved. Please try again.')
      } finally {
        if (input.current != null) input.current.value = ''
      }
    })
  }

  function remove(photoId: string) {
    setError(null)
    start(async () => {
      const uses = await photoUses({ guideId, photoId }).catch(() => ({ ok: false as const, message: 'Not saved. Please try again.' }))
      if (!uses.ok) return setError(uses.message)
      if (!window.confirm(deleteQuestion(uses.uses))) return
      save.run(() => deletePhoto({ guideId, photoId }), () => {})
    })
  }

  return (
    <section aria-label="Photos">
      <h2 className="mt-8 mb-2 text-foreground text-lg font-bold f-display">Photos</h2>
      <div className={`${CARD} px-4 py-3 text-sm f-body text-primary`}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input} type="file" aria-label="Photo to add" className="sr-only" data-testid="photo-input"
            accept=".jpg,.jpeg,.png,.webp"
            onChange={e => { const f = e.target.files?.[0]; if (f != null) add(f) }}
          />
          <Button tone="primary" onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Working…' : 'Add'}</Button>
          <span className="text-xs text-primary/45">{GUIDE_PHOTO_TYPES_TEXT}</span>
        </div>
        <ErrorText>{error ?? save.error}</ErrorText>
        {photos.length === 0
          ? <p className="mt-3 text-primary/45">No photos yet.</p>
          : (
            <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5" aria-label="Guide photos">
              {photos.map((p, i) => (
                <li key={p.id} className="flex flex-col gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a thumbnail from the public bucket, any host */}
                  <img src={p.url} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-xl object-cover bg-primary/4" loading="lazy" />
                  <Button onClick={() => remove(p.id)} disabled={busy || save.pending}>delete</Button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </section>
  )
}
