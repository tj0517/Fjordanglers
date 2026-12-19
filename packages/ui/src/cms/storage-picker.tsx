'use client'

/**
 * "Choose from storage" (FA-7.05, tj D4): browse the allowlisted public buckets — folders and photos,
 * a page at a time — and pick one. The pick is copied into this page's folder of `landing` on the
 * server (@fa/db/cms/storage-picker), which returns its new path; listing and copying happen
 * only there, after the app's action has checked the caller. Thumbnails are the objects' public URLs.
 */
import { useCallback, useEffect, useState } from 'react'
import Image from 'next/image'
import type { PickerFile, PickerFolder } from '@fa/db/cms/storage-picker'
import { RED, SelectInput } from '../editor-fields'
import { useLandingEditor } from './editor-context'
import { useCms } from './cms-context'

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }
const MUTED = 'rgba(10,46,77,0.5)'

function publicUrl(supabaseUrl: string, bucket: string, path: string): string {
  return new URL(`/storage/v1/object/public/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`, supabaseUrl).href
}

type Listing = { folders: PickerFolder[]; files: PickerFile[]; more: boolean; nextOffset: number }

export function StoragePicker({ onPick, onClose }: { onPick: (path: string) => void; onClose: () => void }) {
  const { actions: { listPickerBuckets, listStorageFolder } } = useCms()
  const { ownerKey, copyPhoto, supabaseUrl } = useLandingEditor()
  const [buckets, setBuckets] = useState<string[] | null>(null)
  const [bucket, setBucket] = useState<string>('')
  const [folder, setFolder] = useState('')
  const [listing, setListing] = useState<Listing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void listPickerBuckets().then(r => {
      if (!live) return
      if (!r.success) return setError(r.error)
      setBuckets(r.buckets)
      setBucket(r.buckets[0] ?? '')
    })
    return () => { live = false }
  }, [listPickerBuckets])

  const load = useCallback(async (b: string, f: string, offset: number) => {
    setBusy(true)
    setError(null)
    try {
      const r = await listStorageFolder(b, f, offset)
      if (!r.success) {
        setError(r.error)
        setListing(null)
        return
      }
      setListing(prev => ({
        folders: offset === 0 || prev == null ? r.folders : [...prev.folders, ...r.folders],
        files: offset === 0 || prev == null ? r.files : [...prev.files, ...r.files],
        more: r.more,
        nextOffset: r.nextOffset,
      }))
    } finally {
      setBusy(false)
    }
  }, [listStorageFolder])

  useEffect(() => {
    if (bucket === '') return
    void load(bucket, folder, 0)
  }, [bucket, folder, load])

  async function pick(file: PickerFile) {
    setBusy(true)
    setError(null)
    try {
      const r = await copyPhoto(bucket, file.path)
      if (!r.success) return setError(r.error)
      onPick(r.path)
    } finally {
      setBusy(false)
    }
  }

  const crumbs = folder === '' ? [] : folder.split('/')

  return (
    <div className="flex flex-col gap-3 rounded-xl p-3" style={{ border: '1px solid rgba(10,46,77,0.12)', background: '#FFFFFF' }} data-testid="storage-picker">
      <div className="flex items-center gap-2 flex-wrap">
        <label className="text-xs f-body font-semibold" style={{ color: MUTED }} htmlFor={`picker-bucket-${ownerKey}`}>Bucket</label>
        <div className="min-w-[160px]">
          <SelectInput id={`picker-bucket-${ownerKey}`} value={bucket} disabled={buckets == null || busy} onChange={e => { setBucket(e.target.value); setFolder('') }}>
            {(buckets ?? []).map(b => <option key={b} value={b}>{b}</option>)}
          </SelectInput>
        </div>
        <nav aria-label="Folder" className="flex items-center gap-1 flex-wrap text-xs f-body" style={{ color: MUTED }}>
          <button type="button" className="underline" onClick={() => setFolder('')} disabled={busy}>{bucket || '…'}</button>
          {crumbs.map((c, i) => (
            <span key={`${i}-${c}`} className="flex items-center gap-1">
              <span>/</span>
              <button type="button" className="underline" onClick={() => setFolder(crumbs.slice(0, i + 1).join('/'))} disabled={busy}>{c}</button>
            </span>
          ))}
        </nav>
        <button type="button" className={`${smallButton} ml-auto`} style={smallButtonStyle} onClick={onClose}>Close</button>
      </div>
      <p className="text-[11px] f-body" style={{ color: MUTED }}>
        The photo you pick is copied into this page’s photos (JPG, PNG or WebP, at most 10 MB).
      </p>

      {error != null && <p role="alert" className="text-xs f-body" style={{ color: RED }}>{error}</p>}
      {buckets != null && buckets.length === 0 && <p className="text-xs f-body" style={{ color: MUTED }}>No public bucket to choose from.</p>}

      {listing != null && (
        <>
          {listing.folders.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Folders">
              {listing.folders.map(f => (
                <li key={f.path}>
                  <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => setFolder(f.path)}>
                    📁 {f.label != null ? `${f.label} (${f.name.slice(0, 8)}…)` : f.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {listing.files.length === 0 && listing.folders.length === 0 && <p className="text-xs f-body" style={{ color: MUTED }}>Nothing here.</p>}
          {listing.files.length > 0 && (
            <ul className="grid grid-cols-4 sm:grid-cols-6 gap-2" aria-label={`Photos in ${bucket}/${folder}`}>
              {listing.files.map(f => (
                <li key={f.path}>
                  <button
                    type="button"
                    className="relative block w-full aspect-square overflow-hidden rounded-lg disabled:opacity-40"
                    style={{ background: '#E8E1D6' }}
                    disabled={busy}
                    onClick={() => void pick(f)}
                    aria-label={`Use ${f.name}`}
                    title={f.name}
                  >
                    <Image src={publicUrl(supabaseUrl, bucket, f.path)} alt="" fill sizes="96px" className="object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {listing.more && (
            <button type="button" className={smallButton} style={smallButtonStyle} disabled={busy} onClick={() => void load(bucket, folder, listing.nextOffset)}>
              Show more
            </button>
          )}
        </>
      )}
      {busy && <p className="text-xs f-body" style={{ color: MUTED }} role="status">Working…</p>}
    </div>
  )
}
