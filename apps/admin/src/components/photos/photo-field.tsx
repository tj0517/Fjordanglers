'use client'

import Image from 'next/image'
import { useRef, useState } from 'react'
import { uploadToGuideStorage } from '@fa/db/guide-files-upload'
import type { PhotoFolder } from '@fa/db/shared/content-photos'
import { checkGuideFileName, checkGuideFileSize, GUIDE_PHOTO_TYPES, GUIDE_PHOTO_TYPES_TEXT } from '@fa/db/shared/guides/files'
import { finishPhotoUpload, openPhotoUpload } from '@/actions/photos'
import { Button, ErrorText, SMALL_LABEL } from '@/components/ui/controls'

async function upload(file: File, folder: PhotoFolder): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  // The server says the same; here it is said before the file travels.
  const name = checkGuideFileName(file.name, GUIDE_PHOTO_TYPES)
  if (!name.ok) return name
  const size = checkGuideFileSize(file.size)
  if (!size.ok) return size
  try {
    const opened = await openPhotoUpload({ folder, name: file.name, size: file.size })
    if (!opened.ok) return opened
    const { error } = await uploadToGuideStorage('photo', opened.path, opened.token, file, opened.contentType)
    return error != null ? { ok: false, message: error } : await finishPhotoUpload({ path: opened.path })
  } catch {
    return { ok: false, message: 'No connection. Try again.' }
  }
}

/** One photo of an article or a review: what it is now, another in its place, or none. */
export function PhotoField({ label, url, folder, site, problem = null, onChange, onBusy }: {
  label:    string
  url:      string | null
  folder:   PhotoFolder
  /** The public site: some photos are kept as a path on it. */
  site:     string
  problem?: string | null
  onChange: (url: string | null) => void
  /** While a file is on its way the form must not be saved without it. */
  onBusy:   (busy: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(file: File | undefined) {
    if (file == null) return
    setBusy(true)
    onBusy(true)
    setError(null)
    const result = await upload(file, folder)
    setBusy(false)
    onBusy(false)
    if (input.current != null) input.current.value = ''
    if (result.ok) onChange(result.url)
    else setError(result.message)
  }

  return (
    <div role="group" aria-label={label}>
      <span className={SMALL_LABEL}>{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        {url != null && <Image unoptimized src={new URL(url, site).href} alt="Photo now" width={96} height={72} className="h-18 w-24 rounded-control bg-wash object-contain" />}
        <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : url == null ? 'Upload' : 'Upload another'}</Button>
        {url != null && <Button size="sm" disabled={busy} onClick={() => { setError(null); onChange(null) }}>Remove</Button>}
        <input ref={input} type="file" aria-label={`${label}: file`} className="sr-only" tabIndex={-1} accept=".jpg,.jpeg,.png,.webp" onChange={event => choose(event.target.files?.[0])} />
      </div>
      {url == null && <p className="mt-1.5 text-[12.5px] text-muted">{GUIDE_PHOTO_TYPES_TEXT}.</p>}
      <ErrorText>{error ?? problem}</ErrorText>
    </div>
  )
}
