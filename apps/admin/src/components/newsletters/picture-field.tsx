'use client'

import Image from 'next/image'
import { useRef, useState } from 'react'
import { uploadNewsletterImage } from '@fa/db/newsletter-images-upload'
import type { NewsletterImage } from '@fa/db/shared/newsletter/content'
import { checkUpload, HEAVY_BYTES, newsletterImageUrl, typesText, type ImageUse } from '@fa/db/shared/newsletter/images'
import { finishNewsletterUpload, openNewsletterUpload } from '@/actions/newsletters'
import { Button, ErrorText } from '@/components/ui/controls'

const sizeText = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

async function upload(file: File, use: ImageUse): Promise<{ ok: true; image: NewsletterImage } | { ok: false; message: string }> {
  const check = checkUpload(file.name, file.size, use)
  if (!check.ok) return check
  try {
    const opened = await openNewsletterUpload({ name: file.name, size: file.size, use })
    if (!opened.ok) return opened
    if (!await uploadNewsletterImage(opened.path, opened.token, file, opened.contentType)) return { ok: false, message: 'The picture was not uploaded. Try again.' }
    return await finishNewsletterUpload({ path: opened.path, use })
  } catch {
    return { ok: false, message: 'No connection. Try again.' }
  }
}

/** One picture: what it looks like, how heavy it is, and a way to put another in its place. */
export function PictureField({ label, image, use, storage, problem, onChange }: {
  label:    string
  image:    NewsletterImage | null
  use:      ImageUse
  storage:  string
  problem:  string | null
  onChange: (image: NewsletterImage) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(file: File | undefined) {
    if (file == null) return
    setBusy(true)
    setError(null)
    const result = await upload(file, use)
    setBusy(false)
    if (input.current != null) input.current.value = ''
    if (result.ok) onChange(result.image)
    else setError(result.message)
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {image != null && <Image unoptimized src={newsletterImageUrl(storage, image.path)} alt="" width={96} height={56} className="h-14 w-24 rounded-control bg-wash object-cover" />}
        {image != null && <span className="text-[12.5px] text-muted">{sizeText(image.bytes)}</span>}
        <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : image == null ? 'Upload' : 'Upload another'}</Button>
        <input ref={input} type="file" aria-label={label} className="sr-only" tabIndex={-1} accept={use === 'own' ? '.jpg,.jpeg,.png,.gif' : '.jpg,.jpeg,.png,.gif,.webp'} onChange={event => choose(event.target.files?.[0])} />
      </div>
      {image == null && error == null && <p className="mt-1.5 text-[12.5px] text-muted">{typesText(use)}.</p>}
      {image != null && image.bytes > HEAVY_BYTES && <p className="mt-1.5 text-[12.5px] text-danger">This picture is over 2 MB: on a phone it loads slowly. A smaller one is better.</p>}
      <ErrorText>{error ?? problem}</ErrorText>
    </div>
  )
}
