'use client'

import { useRef, useState } from 'react'
import type { OfferFile } from '@fa/core/offers/client-offer'
import { uploadMessageAttachment } from '@fa/db/message-attachments-upload'
import {
  ATTACHMENTS_MAX_FILES, ATTACHMENTS_TOTAL_MAX_BYTES, ATTACHMENT_TOO_LARGE_TEXT, ATTACHMENT_TYPES, ATTACHMENT_TYPES_TEXT,
  FILES_NEED_EMAIL_TEXT, TOO_MANY_ATTACHMENTS_TEXT, attachmentExt, fileSizeText,
} from '@fa/db/shared/message-attachments'
import { prepareReplyFile, removeReplyFile } from '@/actions/reply'
import { Button, ErrorText } from '@/components/ui/controls'

interface UploadedFile { path: string; name: string; size: number }
export type AttachableOffer = Pick<OfferFile, 'id' | 'name' | 'size'>

const ACCEPT = Object.keys(ATTACHMENT_TYPES).map(ext => `.${ext}`).join(',')

/**
 * The files of one reply (FA-A.35): the client's offer, which the server copies when the reply is sent,
 * and files uploaded for this reply, with the rules of the old panel. Nothing here sends anything.
 */
export function useReplyFiles(inquiryId: string) {
  const [offer, setOffer] = useState<AttachableOffer | null>(null)
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Why one more file of this size does not fit, or null. */
  function tooMuch(size: number, uploaded: UploadedFile[], withOffer: AttachableOffer | null): string | null {
    const all = [...uploaded, ...(withOffer != null ? [withOffer] : [])]
    if (all.length >= ATTACHMENTS_MAX_FILES) return TOO_MANY_ATTACHMENTS_TEXT
    return all.reduce((sum, f) => sum + f.size, size) > ATTACHMENTS_TOTAL_MAX_BYTES ? ATTACHMENT_TOO_LARGE_TEXT : null
  }

  function attachOffer(current: AttachableOffer) {
    const refused = tooMuch(current.size, files, null)
    setError(refused)
    if (refused == null) setOffer(current)
  }

  /** Uploads straight to storage, one file after another; a refusal says why and adds nothing. */
  async function attach(picked: File[]) {
    if (picked.length === 0 || uploading) return
    setError(null); setUploading(true)
    let current = files
    try {
      for (const file of picked) {
        const refused = attachmentExt(file.name) == null ? `"${file.name}" cannot be attached. Use ${ATTACHMENT_TYPES_TEXT}.`
          : file.size === 0 ? `"${file.name}" is empty.`
          : tooMuch(file.size, current, offer)
        if (refused != null) { setError(refused); break }
        const already = current.reduce((sum, f) => sum + f.size, offer?.size ?? 0)
        const issued = await prepareReplyFile({ inquiryId, name: file.name, size: file.size, alreadyAttachedBytes: already })
        if (!issued.ok) { setError(issued.message); break }
        const uploaded = await uploadMessageAttachment(issued.path, issued.token, file, issued.contentType)
        if (uploaded.error != null) { setError(uploaded.error); break }
        current = [...current, { path: issued.path, name: issued.name, size: file.size }]
        setFiles(current)
      }
    } catch {
      setError('The file could not be uploaded. Try again.')
    } finally {
      setUploading(false)
    }
  }

  function detach(path: string) {
    setError(null)
    setFiles(files.filter(f => f.path !== path))
    void removeReplyFile({ inquiryId, path }).catch(() => {})
  }

  return {
    offer, files, uploading, error, attachOffer, attach, detach,
    count: files.length + (offer != null ? 1 : 0),
    detachOffer: () => { setError(null); setOffer(null) },
    clear: () => { setError(null); setOffer(null); setFiles([]) },
    /** What the send says about files; nothing at all when there are none. */
    toSend: {
      ...(files.length > 0 ? { attachmentPaths: files.map(f => f.path) } : {}),
      ...(offer != null ? { offerFileId: offer.id } : {}),
    },
  }
}

export function ReplyFiles({ reply, offer, byEmail, disabled }: {
  reply: ReturnType<typeof useReplyFiles>
  /** The client's current offer file, when the marker is on. */
  offer: AttachableOffer | null
  byEmail: boolean
  disabled: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const busy = disabled || reply.uploading
  if (!byEmail && reply.count === 0) return null
  const line = (key: string, { name, size }: { name: string; size: number }, onRemove: () => void) => (
    <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-0 break-all">{name} <span className="whitespace-nowrap text-muted">· {fileSizeText(size)}</span></span>
      <Button size="sm" disabled={busy} aria-label={`Remove ${name}`} onClick={onRemove}>Remove</Button>
    </li>
  )
  return (
    <div className="flex flex-col gap-2 text-[13.5px]">
      {byEmail && (
        <div className="flex flex-wrap gap-2">
          {offer != null && <Button size="sm" disabled={busy || reply.offer != null} onClick={() => reply.attachOffer(offer)}>Attach offer</Button>}
          <input ref={input} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Files to attach" accept={ACCEPT}
            onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; void reply.attach(picked) }} />
          <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>{reply.uploading ? 'Uploading…' : 'Attach file'}</Button>
        </div>
      )}
      {reply.count > 0 && (
        <ul aria-label="Attached files" className="flex flex-col gap-1.5">
          {reply.offer != null && line('offer', reply.offer, reply.detachOffer)}
          {reply.files.map(f => line(f.path, f, () => reply.detach(f.path)))}
        </ul>
      )}
      {!byEmail && <p className="text-[12.5px] text-danger">{FILES_NEED_EMAIL_TEXT}</p>}
      <ErrorText>{reply.error}</ErrorText>
    </div>
  )
}
