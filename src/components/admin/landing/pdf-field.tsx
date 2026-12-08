'use client'

/**
 * A PDF of a page built from sections (design pass 9: a sample plan's "Offer PDF"). "Upload PDF" puts
 * the file into the page's folder of the `landing` bucket through the same signed upload as a photo
 * (the server checks the type and size again before it issues the URL); the stored value is the
 * object path. "Open" shows the current file; "Remove" empties the field.
 */
import { useRef, useState } from 'react'
import { requestLandingUploadUrl } from '@/actions/landing'
import { LANDING_PDF_TYPE, LANDING_UPLOAD_MAX_BYTES, landingPhotoUrl } from '@/lib/landing/photo'
import { uploadLandingPhoto } from '@/lib/supabase/landing-upload'
import { FieldLabel, Hint, RED } from '@/components/admin/editor-fields'
import { useLandingEditor } from './editor-context'

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

export function PdfField({ label, value, onChange, error, hint }: {
  label: string
  value: string | null
  onChange: (path: string | null) => void
  error?: string
  hint?: string
}) {
  const { pageId, supabaseUrl } = useLandingEditor()
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  async function onFile(file: File | undefined) {
    if (file == null) return
    setUploadError(null)
    if (file.type !== LANDING_PDF_TYPE) return setUploadError('Use a PDF file.')
    if (file.size > LANDING_UPLOAD_MAX_BYTES) return setUploadError('The PDF must be at most 10 MB.')
    setBusy(true)
    try {
      const issued = await requestLandingUploadUrl(pageId, { contentType: file.type, size: file.size })
      if (!issued.success) return setUploadError(issued.error)
      const uploaded = await uploadLandingPhoto(issued.path, issued.token, file)
      if (uploaded.error != null) return setUploadError('The PDF could not be uploaded. Try again, and tell a developer if it keeps happening.')
      onChange(issued.path)
    } finally {
      setBusy(false)
      if (fileInput.current != null) fileInput.current.value = ''
    }
  }

  const name = value == null ? null : value.split('/').pop()
  return (
    <div className="rounded-2xl p-4 flex flex-col gap-3" style={{ border: `1.5px solid ${error != null ? RED : 'rgba(10,46,77,0.1)'}`, background: '#FDFAF7' }} data-testid="pdf-field">
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-2 flex-wrap">
        {value != null ? (
          <a href={landingPhotoUrl(supabaseUrl, value)} target="_blank" rel="noopener noreferrer" className="text-sm f-body font-semibold underline" style={{ color: '#0A2E4D' }}>
            Open {name}
          </a>
        ) : (
          <span className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>No PDF</span>
        )}
        <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => fileInput.current?.click()}>
          {busy ? 'Uploading…' : value != null ? 'Replace PDF' : 'Upload PDF'}
        </button>
        {value != null && (
          <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => onChange(null)}>Remove</button>
        )}
        <input ref={fileInput} type="file" accept={LANDING_PDF_TYPE} className="hidden" onChange={e => void onFile(e.target.files?.[0])} data-testid="pdf-field-input" />
      </div>
      {hint != null && <Hint>{hint}</Hint>}
      {(uploadError ?? error) != null && <p role="alert" className="text-xs f-body" style={{ color: RED }}>{uploadError ?? error}</p>}
    </div>
  )
}
