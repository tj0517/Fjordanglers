'use client'

/**
 * One photo of a page built from sections (FA-7.02): "Replace" (upload into the page's folder of the
 * `landing` bucket through a signed upload URL), "Choose from this page" (the per-page library, O-41),
 * "Choose from storage" (FA-7.05: a photo already in an allowlisted public bucket, copied into the
 * page's folder on the server), alt text (required) and the crop point (CSS object-position) with a
 * live preview of how the photo is cut in a wide and a square frame.
 *
 * The upload URL is asked for only after a file has been picked (tj, 2026-12-06), and the server
 * checks the type and size again before issuing it.
 */
import { useId, useRef, useState } from 'react'
import Image from 'next/image'
import { uploadLandingPhoto } from '@/lib/supabase/landing-upload'
import { LANDING_UPLOAD_MAX_BYTES, LANDING_UPLOAD_TYPES, landingPhotoUrl } from '@/lib/landing/photo'
import { FieldLabel, Hint, RED, TextInput } from '@/components/admin/editor-fields'
import { useLandingEditor } from './editor-context'
import { StoragePicker } from './storage-picker'

export type PhotoValue = { path: string; alt: string; focus: string }

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

function parseFocus(focus: string): [number, number] {
  const m = /^(\d+(?:\.\d+)?)% (\d+(?:\.\d+)?)%$/.exec(focus)
  return m == null ? [50, 50] : [Number(m[1]), Number(m[2])]
}

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)))

export function PhotoField({
  label,
  value,
  onChange,
  onRemove,
  errors,
  errorKey,
  hint,
}: {
  label: string
  value: PhotoValue | null
  onChange: (photo: PhotoValue) => void
  /** Present when the photo may be taken away (a list entry, an optional photo). */
  onRemove?: () => void
  errors: Record<string, string>
  /** The field's path in the form's error map, e.g. `heroGallery.0` or `content.items.1.photo`. */
  errorKey: string
  hint?: string
}) {
  const { owner, canBrowseStorage, requestUpload, supabaseUrl, library, addToLibrary } = useLandingEditor()
  const id = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [showLibrary, setShowLibrary] = useState(false)
  const [showStorage, setShowStorage] = useState(false)
  const [aspect, setAspect] = useState(4 / 3)

  const [x, y] = parseFocus(value?.focus ?? '50% 50%')
  const url = value == null ? null : landingPhotoUrl(supabaseUrl, value.path)
  const fieldError = errors[errorKey]
  const altError = errors[`${errorKey}.alt`]
  const focusError = errors[`${errorKey}.focus`]

  async function onFile(file: File | undefined) {
    if (file == null) return
    setUploadError(null)
    if (!Object.hasOwn(LANDING_UPLOAD_TYPES, file.type)) return setUploadError('Use a JPG, PNG or WebP photo.')
    if (file.size > LANDING_UPLOAD_MAX_BYTES) return setUploadError('The photo must be at most 10 MB.')
    setBusy(true)
    try {
      // Asked for now, after the file was picked — never on load (tj, 2026-12-06).
      const issued = await requestUpload({ contentType: file.type, size: file.size })
      if (!issued.success) return setUploadError(issued.error)
      const uploaded = await uploadLandingPhoto(issued.path, issued.token, file)
      if (uploaded.error != null) return setUploadError(uploaded.error)
      // A new photo keeps the alt text typed for the old one (it usually still fits) and starts centred.
      onChange({ path: issued.path, alt: value?.alt ?? '', focus: '50% 50%' })
      addToLibrary({ path: issued.path, alt: value?.alt ?? '' })
    } finally {
      setBusy(false)
      if (fileInput.current != null) fileInput.current.value = ''
    }
  }

  function setFocus(nx: number, ny: number) {
    if (value != null) onChange({ ...value, focus: `${clamp(nx)}% ${clamp(ny)}%` })
  }

  return (
    <div
      data-testid={`photo-field-${errorKey}`}
      className="rounded-2xl p-4 flex flex-col gap-4"
      style={{ border: `1.5px solid ${fieldError != null ? RED : 'rgba(10,46,77,0.1)'}`, background: '#FDFAF7' }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <FieldLabel>{label}</FieldLabel>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => fileInput.current?.click()}>
            {busy ? 'Uploading…' : value == null ? 'Upload photo' : 'Replace'}
          </button>
          {library.length > 0 && (
            <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => setShowLibrary(s => !s)} aria-expanded={showLibrary}>
              {owner === 'hub' ? 'Choose from this hub' : owner === 'shared' ? 'Choose from this section' : 'Choose from this page'}
            </button>
          )}
          {canBrowseStorage && (
            <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => setShowStorage(s => !s)} aria-expanded={showStorage}>
              Choose from storage
            </button>
          )}
          {onRemove != null && (
            <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={onRemove}>Remove</button>
          )}
        </div>
        <input
          ref={fileInput}
          type="file"
          accept={Object.keys(LANDING_UPLOAD_TYPES).join(',')}
          className="hidden"
          aria-label={`Upload a photo for ${label}`}
          onChange={e => void onFile(e.target.files?.[0])}
        />
      </div>

      {hint != null && <Hint>{hint}</Hint>}
      {uploadError != null && <p role="alert" className="text-xs f-body" style={{ color: RED }}>{uploadError}</p>}
      {fieldError != null && <p className="text-xs f-body" style={{ color: RED }}>{fieldError}</p>}

      {showStorage && (
        <StoragePicker
          onClose={() => setShowStorage(false)}
          onPick={path => {
            onChange({ path, alt: value?.alt ?? '', focus: '50% 50%' })
            addToLibrary({ path, alt: value?.alt ?? '' })
            setShowStorage(false)
          }}
        />
      )}

      {showLibrary && (
        <ul className="grid grid-cols-4 sm:grid-cols-6 gap-2" aria-label="Photos already on this page">
          {library.map(p => (
            <li key={p.path}>
              <button
                type="button"
                className="relative block w-full aspect-square overflow-hidden rounded-lg"
                style={{ outline: value?.path === p.path ? '3px solid #E67E50' : undefined }}
                onClick={() => {
                  onChange({ path: p.path, alt: value?.alt || p.alt, focus: value?.focus ?? '50% 50%' })
                  setShowLibrary(false)
                }}
                aria-label={`Use photo ${p.alt || p.path}`}
              >
                <Image src={landingPhotoUrl(supabaseUrl, p.path)} alt="" fill sizes="96px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {value == null || url == null ? (
        <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>No photo yet.</p>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] f-body mb-2" style={{ color: 'rgba(10,46,77,0.5)' }}>
                Crop point — click the photo
              </p>
              <div
                data-testid="focus-picker"
                className="relative w-full overflow-hidden rounded-xl cursor-crosshair"
                style={{ aspectRatio: aspect, background: '#E8E1D6' }}
                onClick={e => {
                  const r = e.currentTarget.getBoundingClientRect()
                  setFocus(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100)
                }}
              >
                <Image
                  src={url}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 360px, 90vw"
                  className="object-contain"
                  onLoad={e => {
                    const img = e.currentTarget
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) setAspect(img.naturalWidth / img.naturalHeight)
                  }}
                />
                <span
                  aria-hidden
                  className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ left: `${x}%`, top: `${y}%`, border: '3px solid #fff', boxShadow: '0 0 0 2px #E67E50, 0 1px 6px rgba(0,0,0,0.4)' }}
                />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.6)' }}>
                  Left ↔ right: {x}%
                  <input type="range" min={0} max={100} value={x} onChange={e => setFocus(Number(e.target.value), y)} className="w-full" />
                </label>
                <label className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.6)' }}>
                  Top ↕ bottom: {y}%
                  <input type="range" min={0} max={100} value={y} onChange={e => setFocus(x, Number(e.target.value))} className="w-full" />
                </label>
              </div>
              {focusError != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{focusError}</p>}
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] f-body mb-2" style={{ color: 'rgba(10,46,77,0.5)' }}>
                How it is cut on the page
              </p>
              <div className="grid grid-cols-[2fr_1fr] gap-2 items-start">
                <div data-testid="crop-preview-wide" className="relative aspect-[16/9] overflow-hidden rounded-lg">
                  <Image src={url} alt="" fill sizes="240px" className="object-cover" style={{ objectPosition: value.focus }} />
                </div>
                <div data-testid="crop-preview-square" className="relative aspect-square overflow-hidden rounded-lg">
                  <Image src={url} alt="" fill sizes="120px" className="object-cover" style={{ objectPosition: value.focus }} />
                </div>
              </div>
            </div>
          </div>

          <div>
            <FieldLabel htmlFor={`${id}-alt`} required>Alt text</FieldLabel>
            <TextInput
              id={`${id}-alt`}
              value={value.alt}
              maxLength={200}
              invalid={altError != null}
              onChange={e => onChange({ ...value, alt: e.target.value })}
              placeholder="What is in the photo — e.g. “Angler landing a brown trout on the Laxá”"
            />
            {altError != null && <p className="mt-1 text-xs f-body" style={{ color: RED }}>{altError}</p>}
          </div>
        </>
      )}
    </div>
  )
}
