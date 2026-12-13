'use client'

/**
 * What every field of the /admin/pages editor needs to know about the page it edits (FA-7.02): its
 * id (an upload URL is issued for one page), the Supabase URL (a photo's preview URL is built from
 * its path) and the page's photo library — the photos already on this page (O-41: per page only),
 * plus any uploaded in this session; and the guides / offers a section may point at (FA-7.04 D8).
 *
 * The same fields edit a hub's season calendar (tj 2026-12-13): given `hubSlug` instead of `pageId`,
 * uploads and storage copies go to the hub's calendar folder. The fields never call the upload
 * actions themselves — `requestUpload` / `copyPhoto` here pick the one for the owner.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { requestHubCalendarUploadUrl, requestLandingUploadUrl, type LandingUploadUrlResult } from '@/actions/landing'
import { copyStoragePhoto, copyStoragePhotoToHub, type PickerCopyResult } from '@/actions/storage-picker'

export type LibraryPhoto = { path: string; alt: string }

/** The dropdowns of guide / offer pointers (FA-7.04 D8): active guides and active offers; FA-7.07: published blog posts. */
type RefOption = { id: string; label: string }
export type RefOptions = { guides: RefOption[]; offers: RefOption[]; posts?: RefOption[] }

type EditorContext = {
  /** The page being edited; null when the editor edits a hub's calendar. */
  pageId: string | null
  /** A stable key of what is edited (the page id, or `hub:<slug>`) — for element ids. */
  ownerKey: string
  requestUpload: (file: { contentType: string; size: number }) => Promise<LandingUploadUrlResult>
  copyPhoto: (bucket: string, path: string) => Promise<PickerCopyResult>
  supabaseUrl: string
  library: LibraryPhoto[]
  addToLibrary: (photo: LibraryPhoto) => void
  refOptions: RefOptions
}

const NO_REF_OPTIONS: RefOptions = { guides: [], offers: [] }

const Ctx = createContext<EditorContext | null>(null)

export function LandingEditorProvider({
  pageId = null,
  hubSlug = null,
  supabaseUrl,
  library: initial,
  refOptions = NO_REF_OPTIONS,
  children,
}: {
  /** Exactly one of the two: the page, or the hub whose calendar is edited. */
  pageId?: string | null
  hubSlug?: string | null
  supabaseUrl: string
  library: LibraryPhoto[]
  refOptions?: RefOptions
  children: React.ReactNode
}) {
  const [library, setLibrary] = useState(initial)
  const addToLibrary = useCallback((photo: LibraryPhoto) => {
    setLibrary(prev => (prev.some(p => p.path === photo.path) ? prev : [photo, ...prev]))
  }, [])
  const requestUpload = useCallback(
    (file: { contentType: string; size: number }) =>
      hubSlug != null ? requestHubCalendarUploadUrl(hubSlug, file) : requestLandingUploadUrl(pageId ?? '', file),
    [pageId, hubSlug],
  )
  const copyPhoto = useCallback(
    (bucket: string, path: string) =>
      hubSlug != null ? copyStoragePhotoToHub(hubSlug, bucket, path) : copyStoragePhoto(pageId ?? '', bucket, path),
    [pageId, hubSlug],
  )
  const ownerKey = hubSlug != null ? `hub:${hubSlug}` : pageId ?? ''
  const value = useMemo(
    () => ({ pageId, ownerKey, requestUpload, copyPhoto, supabaseUrl, library, addToLibrary, refOptions }),
    [pageId, ownerKey, requestUpload, copyPhoto, supabaseUrl, library, addToLibrary, refOptions],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLandingEditor(): EditorContext {
  const ctx = useContext(Ctx)
  if (ctx == null) throw new Error('useLandingEditor outside LandingEditorProvider')
  return ctx
}
