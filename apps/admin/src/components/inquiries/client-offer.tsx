'use client'

import { useRef, useTransition } from 'react'
import type { ClientOffer, OfferFile } from '@fa/core/offers/client-offer'
import { uploadClientOffer } from '@fa/db/client-offer-upload'
import { OFFER_FILE_ACCEPT, checkOfferFile } from '@fa/db/shared/client-offer'
import { finishOfferFile, openOfferFile, prepareOfferFile, removeOfferFile, setClientOffer } from '@/actions/client-offer'
import { Button, CARD, EYEBROW, ErrorText } from '@/components/ui/controls'
import { momentText } from '@/lib/inquiry-list'
import { useOpenFile } from '@/lib/use-open-file'
import { useSave } from '@/lib/use-save'
import { FileName } from './file-name'

/**
 * On the Offer tab (FA-A.35, agreed with tj 23 Dec): whether this client has a custom offer, and its
 * file. Replacing or removing it keeps the old one under "Previous files"; turning the marker off only
 * hides them. The guide never gets the file.
 */
export function ClientOfferSection({ inquiryId, offer, now }: { inquiryId: string; offer: ClientOffer; now: number }) {
  const input = useRef<HTMLInputElement>(null)
  const { run, error, setError, pending } = useSave()
  const marker = useSave()
  const [uploading, startUpload] = useTransition()
  const file = useOpenFile()
  const { on, current, previous } = offer
  const busy = pending || uploading || marker.pending

  function upload(picked: File) {
    setError(null)
    startUpload(async () => {
      try {
        const check = checkOfferFile(picked.name, picked.size)
        if (!check.ok) return setError(check.message)
        const prepared = await prepareOfferFile({ inquiryId, name: picked.name, size: picked.size })
        if (!prepared.ok) return setError(prepared.message)
        const sent = await uploadClientOffer(prepared.path, prepared.token, picked, prepared.contentType)
        if (sent.error != null) return setError(sent.error)
        const done = await finishOfferFile({ inquiryId, path: prepared.path, expectedFileId: current?.id ?? null })
        if (!done.ok) setError(done.message)
      } catch {
        setError('Not saved. Please try again.')
      } finally {
        if (input.current != null) input.current.value = ''
      }
    })
  }

  function remove(shown: OfferFile) {
    if (!window.confirm(`Remove ${shown.name}? It stays in Previous files.`)) return
    run(() => removeOfferFile({ inquiryId, fileId: shown.id }), () => {})
  }

  const line = (f: OfferFile) => (
    <span className="min-w-0 break-words">
      <FileName name={f.name} onOpen={() => void file.open(f.name, () => openOfferFile({ inquiryId, fileId: f.id }))} />
      <span className="text-muted">{f.by != null && ` · ${f.by}`} · {momentText(f.at, now)}</span>
    </span>
  )
  const pick = (label: string) => (
    <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>{uploading ? 'Uploading…' : label}</Button>
  )

  return (
    <section aria-label="Client offer" className={`${CARD} mt-6 p-5 text-[13.5px] text-primary`}>
      <h2 className={`${EYEBROW} mb-3`}>Client offer</h2>
      <label className="flex min-h-11 items-center gap-2 lg:min-h-0">
        <input type="checkbox" className="size-4 accent-primary" checked={marker.pending ? !on : on} disabled={busy}
          onChange={() => marker.run(() => setClientOffer({ inquiryId, on: !on }), () => {})} />
        This client has a custom offer
      </label>
      {on && (
        <div className="mt-3 flex flex-col gap-3 sm:pl-6">
          <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Offer file to upload" accept={OFFER_FILE_ACCEPT}
            onChange={e => { const picked = e.target.files?.[0]; if (picked != null) upload(picked) }} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {current == null
              ? <><span className="text-muted">No file yet</span>{pick('Upload PDF or Word')}</>
              : <>{line(current)}<span className="flex gap-2">{pick('Replace')}<Button size="sm" disabled={busy} onClick={() => remove(current)}>Remove</Button></span></>}
          </div>
          {previous.length > 0 && (
            <details>
              <summary className="cursor-pointer text-muted">Previous files ({previous.length})</summary>
              <ul aria-label="Previous files" className="mt-2 flex flex-col gap-2">
                {previous.map(f => <li key={f.id}>{line(f)}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
      <ErrorText>{marker.error ?? error ?? file.error}</ErrorText>
    </section>
  )
}
