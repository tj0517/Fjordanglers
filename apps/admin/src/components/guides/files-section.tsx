'use client'

import { useRef, useState, useTransition } from 'react'
import { Upload } from 'lucide-react'
import { uploadToGuideStorage } from '@fa/db/guide-files-upload'
import { GUIDE_FILE_TYPES_TEXT, fileSizeText } from '@fa/db/shared/guides/files'
import { chooseProofFile, deleteFile, finishFileUpload, prepareFileUpload, previewFile } from '@/actions/guide-management'
import { useSave } from '@/lib/use-save'
import { Button, ErrorText, SECTION_TITLE } from '@/components/ui/controls'
import { EmptyState } from '@/components/ui/states'
import { ROWS } from '@/components/ui/table'
import { FIELD_GRID } from './field-grid'

export interface FileView { id: string; name: string; size: number; path: string; added: string }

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
    <div data-testid="agreement-proof" className={FIELD_GRID}>
      <p className="min-w-0 text-[12.5px] text-muted lg:text-[13.5px]">Proof</p>
      <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
        <p className="break-words">
          {proof != null ? proof.name : proofPath ?? <span className="text-muted">—</span>}
        </p>
        {proofPath != null && decided != null && <p className="text-[12.5px] text-muted">✓ confirmed ({decided})</p>}
        {files.length === 0 && <p className="text-[12.5px] text-muted">Upload the file under Files first.</p>}
        {choosing && (
          <ul className="mt-2" aria-label="Choose the proof">
            {files.map(f => (
              <li key={f.id}>
                <button
                  type="button" disabled={pending || f.path === proofPath}
                  onClick={() => run(() => chooseProofFile({ guideId, fileId: f.id }), r => { if (r.ok) setChoosing(false) })}
                  className="min-h-11 cursor-pointer break-all text-left underline disabled:no-underline disabled:opacity-50 lg:min-h-7"
                >
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <ErrorText>{error ?? preview.error}</ErrorText>
      </div>
      <div className="col-start-2 row-start-1 flex flex-wrap justify-end gap-2 lg:col-start-3">
        {proof != null && <Button size="sm" onClick={() => preview.open(proof.id)}>Preview</Button>}
        <Button size="sm" onClick={() => setChoosing(c => !c)} disabled={files.length === 0}>choose from files</Button>
      </div>
    </div>
  )
}

/** The columns of the list on a computer: the same for the head and for every row. */
const COLUMNS = 'lg:grid-cols-[50fr_12fr_18fr_20fr]'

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
    <section aria-label="Files" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className={SECTION_TITLE}>Files</h2>
        <input
          ref={input} type="file" aria-label="File to upload" className="sr-only" data-testid="file-input"
          accept=".pdf,.jpg,.jpeg,.png,.heic,.webp,.docx,.xlsx"
          onChange={e => { const f = e.target.files?.[0]; if (f != null) upload(f) }}
        />
        <Button tone="accent" onClick={() => input.current?.click()} disabled={uploading}>
          <Upload size={16} aria-hidden />{uploading ? 'Uploading…' : 'Upload'}
        </Button>
      </div>
      <ErrorText>{uploadError}</ErrorText>
      {files.length === 0
        ? <EmptyState title="No files yet." />
        : (
          <div className={ROWS}>
            <div aria-hidden className={`hidden h-[34px] items-center gap-x-4 bg-background px-4 text-xs font-medium text-muted lg:grid ${COLUMNS}`}>
              <span>Name</span><span className="text-right">Size</span><span>Added</span>
            </div>
            <ul className="divide-y divide-line-soft" aria-label="Guide files">
              {files.map(f => (
                <li key={f.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 ${COLUMNS}`}>
                  <span className="min-w-0 break-all">
                    <span className="font-semibold">{f.name}</span>
                    {f.path === proofPath && <span className="text-[12.5px] text-muted"> · agreement proof</span>}
                  </span>
                  <span className="text-[12.5px] text-muted lg:contents">
                    <span className="lg:text-right lg:text-[13.5px] lg:text-primary">{fileSizeText(f.size)}</span>
                    <span className="lg:hidden"> · </span>
                    <span className="lg:text-[13.5px]">{f.added}</span>
                  </span>
                  <div className="col-span-2 flex gap-2 lg:col-span-1 lg:justify-end">
                    <Button size="sm" onClick={() => preview.open(f.id)}>Preview</Button>
                    <Button size="sm" onClick={() => remove(f)} disabled={pending}>Delete</Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      <p className="text-[12.5px] text-muted">{GUIDE_FILE_TYPES_TEXT}</p>
      <ErrorText>{error ?? preview.error}</ErrorText>
    </section>
  )
}
