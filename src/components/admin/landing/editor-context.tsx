'use client'

/**
 * What every field of the /admin/pages editor needs to know about the page it edits (FA-7.02): its
 * id (an upload URL is issued for one page), the Supabase URL (a photo's preview URL is built from
 * its path) and the page's photo library — the photos already on this page (O-41: per page only),
 * plus any uploaded in this session.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

export type LibraryPhoto = { path: string; alt: string }

type EditorContext = {
  pageId: string
  supabaseUrl: string
  library: LibraryPhoto[]
  addToLibrary: (photo: LibraryPhoto) => void
}

const Ctx = createContext<EditorContext | null>(null)

export function LandingEditorProvider({
  pageId,
  supabaseUrl,
  library: initial,
  children,
}: {
  pageId: string
  supabaseUrl: string
  library: LibraryPhoto[]
  children: React.ReactNode
}) {
  const [library, setLibrary] = useState(initial)
  const addToLibrary = useCallback((photo: LibraryPhoto) => {
    setLibrary(prev => (prev.some(p => p.path === photo.path) ? prev : [photo, ...prev]))
  }, [])
  const value = useMemo(() => ({ pageId, supabaseUrl, library, addToLibrary }), [pageId, supabaseUrl, library, addToLibrary])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLandingEditor(): EditorContext {
  const ctx = useContext(Ctx)
  if (ctx == null) throw new Error('useLandingEditor outside LandingEditorProvider')
  return ctx
}
