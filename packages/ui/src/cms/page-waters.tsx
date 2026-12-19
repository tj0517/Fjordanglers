'use client'

/**
 * The waters on a page's water map, in /admin/pages/<id>/waters (FA-7.05): order (move up / down),
 * remove (after a confirmation), a link to each water's editor, and "Add a water" — a search of
 * the OSM catalog by name. Each result shows the nearest town and a small picture of its shape,
 * because names repeat (183 lake names occur more than once). Each change is saved at once.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { CatalogSearchResult, MapWaterActionResult } from '@fa/db/cms/map-waters-write'
import { FieldLabel, Hint, RED, TextInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import type { MapWaterKind } from '@fa/db/shared/map/water'
import { useCms } from './cms-context'

export type PageWaterRow = {
  id: string
  name: string
  osmName: string
  osmRef: string
  kind: MapWaterKind
  hasDescription: boolean
  photoCount: number
  guideCount: number
  alsoOn: string[]
}

type Hit = Extract<CatalogSearchResult, { success: true }>['hits'][number]

const KIND_LABEL: Record<MapWaterKind, string> = { lake: 'Lake', river: 'River', stream: 'Stream' }
const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }
const MUTED = 'rgba(10,46,77,0.5)'

function Preview({ hit }: { hit: Hit }) {
  return (
    <svg width="64" height="48" viewBox="0 0 64 48" aria-hidden="true" className="flex-none rounded-lg" style={{ background: '#F4F1EC' }}>
      {hit.preview.area !== '' && <path d={hit.preview.area} fill="#E67E50" fillRule="evenodd" />}
      {hit.preview.line !== '' && <path d={hit.preview.line} fill="none" stroke="#E67E50" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />}
    </svg>
  )
}

export function PageWaters({ pageId, waters }: { pageId: string; waters: PageWaterRow[] }) {
  const { actions: { addWaterToPage, moveWaterOnPage, removeWaterFromPage, searchWaterCatalog }, links } = useCms()
  const router = useRouter()
  const [isPending, run] = useLockedAction()
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)

  function act(call: () => Promise<MapWaterActionResult>, after?: () => void) {
    setError(null)
    run(async () => {
      const result = await call()
      if (!result.success) setError(result.error)
      else after?.()
      router.refresh()
    })
  }

  async function search(e: React.FormEvent) {
    e.preventDefault()
    setSearchError(null)
    setSearching(true)
    try {
      const result = await searchWaterCatalog(pageId, query)
      if (!result.success) {
        setSearchError(result.error)
        setHits(null)
      } else setHits(result.hits)
    } finally {
      setSearching(false)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="waters-on-page" className="flex flex-col gap-3">
        <h2 id="waters-on-page" className="text-[#0A2E4D] text-lg font-bold f-display">On this page</h2>
        {waters.length === 0 && <p className="text-sm f-body" style={{ color: MUTED }}>No waters yet — the page draws no map.</p>}
        <ol className="flex flex-col gap-2" data-testid="page-waters">
          {waters.map((w, i) => (
            <li
              key={w.id}
              data-testid={`water-row-${i}`}
              className="flex items-center gap-3 flex-wrap rounded-2xl px-4 py-3"
              style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.08)' }}
            >
              <span className="text-xs font-bold tabular-nums f-body" style={{ color: 'rgba(10,46,77,0.4)' }}>{i + 1}</span>
              <div className="min-w-0 flex-1">
                <Link href={`${links.pages}/${pageId}/waters/${w.id}`} className="text-sm font-semibold f-body hover:underline" style={{ color: '#0A2E4D' }}>
                  {w.name}
                </Link>
                <p className="text-[11px] f-body mt-0.5 flex gap-2 flex-wrap" style={{ color: MUTED }}>
                  <span>{KIND_LABEL[w.kind]}</span>
                  {w.osmName !== w.name && <span>· OSM: {w.osmName}</span>}
                  <span>· {w.guideCount} {w.guideCount === 1 ? 'guide' : 'guides'}</span>
                  <span>· {w.photoCount} {w.photoCount === 1 ? 'photo' : 'photos'}</span>
                  {!w.hasDescription && <span>· no description</span>}
                  {w.alsoOn.length > 0 && <span className="font-semibold">· also on {w.alsoOn.join(', ')}</span>}
                </p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button type="button" className={smallButton} style={smallButtonStyle} disabled={isPending || i === 0} onClick={() => act(() => moveWaterOnPage(pageId, w.id, 'up'))} aria-label={`Move ${w.name} up`}>Move up</button>
                <button type="button" className={smallButton} style={smallButtonStyle} disabled={isPending || i === waters.length - 1} onClick={() => act(() => moveWaterOnPage(pageId, w.id, 'down'))} aria-label={`Move ${w.name} down`}>Move down</button>
                <button
                  type="button"
                  className={smallButton}
                  style={{ ...smallButtonStyle, color: RED, borderColor: 'rgba(179,38,30,0.35)' }}
                  disabled={isPending}
                  onClick={() => {
                    const others = w.alsoOn.length > 0 ? ` It stays on ${w.alsoOn.join(', ')}.` : ''
                    if (window.confirm(`Remove “${w.name}” from this page’s map?${others} Its description, photos and guides are kept.`)) act(() => removeWaterFromPage(pageId, w.id))
                  }}
                  aria-label={`Remove ${w.name}`}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ol>
        {error != null && <p role="alert" className="text-sm f-body" style={{ color: RED }}>{error}</p>}
      </section>

      <section aria-labelledby="add-water" className="flex flex-col gap-3">
        <h2 id="add-water" className="text-[#0A2E4D] text-lg font-bold f-display">Add a water</h2>
        <form onSubmit={search} className="flex items-end gap-3 flex-wrap" role="search">
          <div className="min-w-[260px] flex-1">
            <FieldLabel htmlFor="water-search">Name of a lake, river or stream</FieldLabel>
            <TextInput id="water-search" value={query} maxLength={80} onChange={e => setQuery(e.target.value)} placeholder="e.g. Þingvallavatn, Sog, thingvalla" />
            <Hint>From OpenStreetMap (Iceland, 4,176 named waters). Accents are optional: “holaa” finds Hólaá.</Hint>
          </div>
          <button type="submit" disabled={searching || query.trim().length < 2} className="px-5 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40" style={{ background: '#0A2E4D', color: '#F8FAFB' }}>
            {searching ? 'Searching…' : 'Search'}
          </button>
        </form>
        {searchError != null && <p role="alert" className="text-sm f-body" style={{ color: RED }}>{searchError}</p>}
        {hits != null && hits.length === 0 && <p className="text-sm f-body" style={{ color: MUTED }}>No water of that name in the catalog.</p>}
        {hits != null && hits.length > 0 && (
          <ul className="flex flex-col gap-2" data-testid="catalog-hits">
            {hits.map(h => (
              <li key={h.ref} className="flex items-center gap-3 rounded-2xl px-3 py-2" style={{ background: '#FDFAF7', border: '1px solid rgba(10,46,77,0.08)' }}>
                <Preview hit={h} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold f-body" style={{ color: '#0A2E4D' }}>{h.name}</p>
                  <p className="text-[11px] f-body" style={{ color: MUTED }}>
                    {KIND_LABEL[h.kind]} · near {h.town} ({h.km} km) · <a href={`https://www.openstreetmap.org/${h.ref}`} target="_blank" rel="noreferrer" className="underline">OSM {h.ref}</a>
                  </p>
                </div>
                <button
                  type="button"
                  className={smallButton}
                  style={smallButtonStyle}
                  disabled={isPending || h.onPage}
                  onClick={() => act(() => addWaterToPage(pageId, h.ref), () => setHits(prev => prev?.map(x => (x.ref === h.ref ? { ...x, onPage: true } : x)) ?? null))}
                  aria-label={`Add ${h.name} near ${h.town}`}
                >
                  {h.onPage ? 'On the page' : 'Add'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
