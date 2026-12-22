'use client'

import { useRef, useState, useTransition } from 'react'
import { Plus } from 'lucide-react'
import { uploadToGuideStorage } from '@fa/db/guide-files-upload'
import type { PhotoUse } from '@fa/db/guides/files'
import { GUIDE_PHOTO_TYPES_TEXT } from '@fa/db/shared/guides/files'
import { deletePhoto, finishPhotoUpload, photoUses, preparePhotoUpload } from '@/actions/guide-management'
import { useSave } from '@/lib/use-save'
import { Button, CARD, ErrorText, SECTION_TITLE } from '@/components/ui/controls'
import { EmptyState } from '@/components/ui/states'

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
    <section aria-label="Photos" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className={SECTION_TITLE}>Photos</h2>
          <p className="text-[12.5px] text-muted">{GUIDE_PHOTO_TYPES_TEXT}</p>
        </div>
        <input
          ref={input} type="file" aria-label="Photo to add" className="sr-only" data-testid="photo-input"
          accept=".jpg,.jpeg,.png,.webp"
          onChange={e => { const f = e.target.files?.[0]; if (f != null) add(f) }}
        />
        <Button tone="accent" onClick={() => input.current?.click()} disabled={busy}>
          <Plus size={16} aria-hidden />{busy ? 'Working…' : 'Add'}
        </Button>
      </div>
      <ErrorText>{error ?? save.error}</ErrorText>
      {photos.length === 0
        ? <EmptyState title="No photos yet." />
        : (
          <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Guide photos">
            {photos.map((p, i) => (
              <li key={p.id} className={`flex min-w-0 flex-col overflow-hidden ${CARD}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a thumbnail from the public bucket, any host */}
                <img src={p.url} alt={`Photo ${i + 1}`} className="h-[120px] w-full bg-wash object-cover lg:h-[180px]" loading="lazy" />
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <span aria-hidden className="text-[12.5px] text-muted">Photo {i + 1}</span>
                  <Button size="sm" onClick={() => remove(p.id)} disabled={busy || save.pending}>Delete</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
