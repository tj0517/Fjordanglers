'use client'

/**
 * What every field of the /admin/pages editor needs to know about the page it edits (FA-7.02): its
 * id (an upload URL is issued for one page), the Supabase URL (a photo's preview URL is built from
 * its path) and the page's photo library — the photos already on this page (O-41: per page only),
 * plus any uploaded in this session; and the guides / offers a section may point at (FA-7.04 D8).
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

export type LibraryPhoto = { path: string; alt: string }

/** The dropdowns of guide / offer pointers (FA-7.04 D8): active guides and active offers; FA-7.07: published blog posts. */
type RefOption = { id: string; label: string }
export type RefOptions = { guides: RefOption[]; offers: RefOption[]; posts?: RefOption[] }

type EditorContext = {
  pageId: string
  supabaseUrl: string
  library: LibraryPhoto[]
  addToLibrary: (photo: LibraryPhoto) => void
  refOptions: RefOptions
}

const NO_REF_OPTIONS: RefOptions = { guides: [], offers: [] }

const Ctx = createContext<EditorContext | null>(null)

export function LandingEditorProvider({
  pageId,
  supabaseUrl,
  library: initial,
  refOptions = NO_REF_OPTIONS,
  children,
}: {
  pageId: string
  supabaseUrl: string
  library: LibraryPhoto[]
  refOptions?: RefOptions
  children: React.ReactNode
}) {
  const [library, setLibrary] = useState(initial)
  const addToLibrary = useCallback((photo: LibraryPhoto) => {
    setLibrary(prev => (prev.some(p => p.path === photo.path) ? prev : [photo, ...prev]))
  }, [])
  const value = useMemo(
    () => ({ pageId, supabaseUrl, library, addToLibrary, refOptions }),
    [pageId, supabaseUrl, library, addToLibrary, refOptions],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLandingEditor(): EditorContext {
  const ctx = useContext(Ctx)
  if (ctx == null) throw new Error('useLandingEditor outside LandingEditorProvider')
  return ctx
}
