'use client'

import { useRef, useState, useTransition } from 'react'
import { uploadToGuideStorage } from '@fa/db/guide-files-upload'
import { GUIDE_FILE_TYPES_TEXT, fileSizeText } from '@fa/db/shared/guides/files'
import { chooseProofFile, deleteFile, finishFileUpload, prepareFileUpload, previewFile } from '@/actions/guide-management'
import { useSave } from '@/lib/use-save'
import { Button, CARD, ErrorText, SMALL_LABEL } from '@/components/ui/controls'

export interface FileView { id: string; name: string; size: number; path: string }

/**
 * Opens a link that works a few minutes. The tab is opened before the server answers, so the browser
 * does not take it for a pop-up.
 */
function usePreview(guideId: string) {
  const [error, setError] = useState<string | null>(null)
  async function open(fileId: string) {
    setError(null)
    const tab = window.open('', '_blank')
    const result = await previewFile({ guideId, fileId }).catch(() => ({ ok: false as const, message: 'Not saved. Please try again.' }))
    if (!result.ok) {
      tab?.close()
      return setError(result.message)
    }
    if (tab == null) window.location.assign(result.url)
    else tab.location.href = result.url
  }
  return { open, error }
}

/** "Proof" in the Agreement group, laid out as a FieldRow: the file the proof points at, and choosing another. */
export function ProofRow({ guideId, files, proofPath, decided }: {
  guideId: string; files: FileView[]; proofPath: string | null; decided: string | null
}) {
  const proof = proofPath == null ? null : files.find(f => f.path === proofPath) ?? null
  const [choosing, setChoosing] = useState(false)
  const { run, error, pending } = useSave()
  const preview = usePreview(guideId)

  return (
    <div data-testid="agreement-proof" className="px-4 py-3 lg:grid lg:grid-cols-[12rem_1fr] lg:gap-6 lg:px-5">
      <p className="text-sm f-body text-foreground/55">Proof</p>
      <div className="mt-1 min-w-0 lg:mt-0">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-sm f-body text-foreground break-words">
              {proof != null ? proof.name : proofPath ?? <span className="text-foreground/35">—</span>}
            </p>
            {proofPath != null && decided != null && <p className="text-xs f-body text-foreground/45">✓ confirmed ({decided})</p>}
            {files.length === 0 && <p className="text-xs f-body text-foreground/45">Upload the file under Files first.</p>}
          </div>
          <div className="flex gap-2">
            {proof != null && <Button onClick={() => preview.open(proof.id)}>preview</Button>}
            <Button onClick={() => setChoosing(c => !c)} disabled={files.length === 0}>choose from files</Button>
          </div>
        </div>
        {choosing && (
          <ul className="mt-2 space-y-1 text-sm f-body text-foreground" aria-label="Choose the proof">
            {files.map(f => (
              <li key={f.id}>
                <button
                  type="button" disabled={pending || f.path === proofPath}
                  onClick={() => run(() => chooseProofFile({ guideId, fileId: f.id }), r => { if (r.ok) setChoosing(false) })}
                  className="text-left underline cursor-pointer disabled:no-underline disabled:opacity-50"
                >
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <ErrorText>{error ?? preview.error}</ErrorText>
      </div>
    </div>
  )
}

/** The guide's private folder: upload, preview, delete. The guide does not see it. */
export function FilesSection({ guideId, files, proofPath }: { guideId: string; files: FileView[]; proofPath: string | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, startUpload] = useTransition()
  const [uploadError, setUploadError] = useState<string | null>(null)
  const { run, error, pending } = useSave()
  const preview = usePreview(guideId)

  function upload(file: File) {
    setUploadError(null)
    startUpload(async () => {
      try {
        const prepared = await prepareFileUpload({ guideId, name: file.name, size: file.size })
        if (!prepared.ok) return setUploadError(prepared.message)
        const sent = await uploadToGuideStorage('file', prepared.path, prepared.token, file, prepared.contentType)
        if (sent.error != null) return setUploadError(sent.error)
        const done = await finishFileUpload({ guideId, path: prepared.path })
        if (!done.ok) return setUploadError(done.message)
      } catch {
        setUploadError('Not saved. Please try again.')
      } finally {
        if (input.current != null) input.current.value = ''
      }
    })
  }

  function remove(f: FileView) {
    const isProof = f.path === proofPath
    if (!window.confirm(`Delete ${f.name}?${isProof ? ' It is the agreement proof: the proof becomes empty.' : ''}`)) return
    run(() => deleteFile({ guideId, fileId: f.id }), () => {})
  }

  return (
    <section aria-label="Files">
      <h2 className="mt-8 mb-2 text-foreground text-lg font-bold f-display">Files</h2>
      <div className={`${CARD} px-4 py-3 text-sm f-body text-primary`}>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input} type="file" aria-label="File to upload" className="sr-only" data-testid="file-input"
            accept=".pdf,.jpg,.jpeg,.png,.heic,.webp,.docx,.xlsx"
            onChange={e => { const f = e.target.files?.[0]; if (f != null) upload(f) }}
          />
          <Button tone="primary" onClick={() => input.current?.click()} disabled={uploading}>{uploading ? 'Uploading…' : 'Upload'}</Button>
          <span className="text-xs text-primary/45">{GUIDE_FILE_TYPES_TEXT}</span>
        </div>
        <ErrorText>{uploadError}</ErrorText>
        {files.length === 0
          ? <p className="mt-3 text-primary/45">No files yet.</p>
          : (
            <ul className="mt-3 divide-y divide-primary/8" aria-label="Guide files">
              {files.map(f => (
                <li key={f.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="flex-1 break-all">{f.name} <span className="text-primary/45">· {fileSizeText(f.size)}{f.path === proofPath ? ' · agreement proof' : ''}</span></span>
                  <Button onClick={() => preview.open(f.id)}>preview</Button>
                  <Button onClick={() => remove(f)} disabled={pending}>delete</Button>
                </li>
              ))}
            </ul>
          )}
        <ErrorText>{error ?? preview.error}</ErrorText>
      </div>
    </section>
  )
}
