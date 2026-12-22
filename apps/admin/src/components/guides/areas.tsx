'use client'

import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import type { GuideArea } from '@fa/db/guides/areas'
import { addArea, renameArea, reshapeArea } from '@/actions/guides'
import { boundsOf } from '@/lib/country-bounds'
import type { PriceView } from '@/lib/guide-view'
import { useSave } from '@/lib/use-save'
import type { DrawnShape } from './area-map'
import { DeleteArea } from './delete-area'
import { Labelled } from './price-parts'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE } from '@/components/ui/controls'
import { ROWS } from '@/components/ui/table'

const AreaMap = dynamic(() => import('./area-map'), {
  ssr: false,
  loading: () => <div className="h-[260px] rounded-card border border-line bg-wash lg:h-[420px]" />,
})

/** The columns of the list on a computer: the same for the head and for every row. */
const COLUMNS = 'lg:grid-cols-[2fr_1fr_2fr]'

/** `areaId` null = a new area. `started`: a shape with a point on the map, not closed yet. `stale`: somebody else changed it first, so what is saved now is shown too. */
interface Draft { areaId: string | null; name: string; shapes: DrawnShape[]; outlining: boolean; started: boolean; stale: boolean }

/**
 * Where the guide works (FA-A.12). Every change names the version of the area on the screen, so a
 * change somebody else made in between is refused, the card refreshes, and the person sees it.
 */
export function Areas({ guideId, areas, entries, country }: {
  guideId: string; areas: GuideArea[]; entries: PriceView[]; country: string | null
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const { run, error, setError, pending } = useSave()
  const nextKey = useRef(0)

  const drawn = (ring: DrawnShape['ring']): DrawnShape => ({ key: nextKey.current++, ring })
  const change = (next: Partial<Draft>) => setDraft(now => (now == null ? null : { ...now, ...next }))
  const open = (next: Draft | null) => { setError(null); setRenaming(null); setDraft(next) }

  const edited = areas.find(a => a.id === draft?.areaId)
  /** Being edited, but somebody deleted it: what is drawn can only be saved as a new area. */
  const gone = draft?.areaId != null && edited == null
  const busy = draft != null || pending

  /** Outlining is over: closed, dropped, or ended with Escape. */
  function stopOutlining() {
    change({ outlining: false, started: false })
    setError(null)
  }

  function saveDraft({ name, shapes, started }: Draft) {
    if (started) return setError('Close the shape you started, or drop it.')
    const shape = { type: 'MultiPolygon' as const, coordinates: shapes.map(s => [s.ring]) }
    run(
      () => edited == null
        ? addArea({ guideId, name, shape })
        : reshapeArea({ guideId, areaId: edited.id, version: edited.version, shape }),
      (result) => {
        if (result.ok) setDraft(null)
        else if (result.reason === 'stale') change({ stale: true })
      },
    )
  }

  function saveName(area: GuideArea, name: string) {
    run(() => renameArea({ guideId, areaId: area.id, version: area.version, name }), (result) => { if (result.ok) setRenaming(null) })
  }

  const toDelete = areas.find(a => a.id === deleting)

  return (
    <section aria-label="Areas" className="flex flex-col gap-4 lg:gap-5">
      <div className="flex min-h-[34px] items-center justify-between gap-4">
        <h2 className={SECTION_TITLE}>Areas</h2>
        {/* Drawing needs a mouse: from the width where the panel shows its computer layout (tj, 2026-12-20). */}
        <div className="hidden lg:block">
          <Button tone="accent" disabled={busy} onClick={() => open({ areaId: null, name: '', shapes: [], outlining: true, started: false, stale: false })}>Draw area</Button>
        </div>
      </div>

      <AreaMap
        areas={areas.filter(a => a.id !== draft?.areaId || draft.stale)}
        initial={boundsOf(country)}
        draft={draft == null ? null : {
          focus:      draft.areaId != null,
          shapes:     draft.shapes,
          // Not while a save is on its way: a shape started then would be lost with the form.
          outlining:  draft.outlining && !pending,
          onStarted:  () => change({ started: true }),
          onOutlined: ring => setDraft(now => (now == null ? null : { ...now, shapes: [...now.shapes, drawn(ring)] })),
          onStop:     stopOutlining,
          onEdited:   (key, ring) => setDraft(now => (
            now == null ? null : { ...now, shapes: now.shapes.map(s => (s.key === key ? { key, ring } : s)) }
          )),
        }}
      />

      {draft != null && (
        <form
          aria-label={draft.areaId == null ? 'New area' : 'Edit shape'} className={`${CARD} px-4 py-4`}
          onSubmit={(e) => { e.preventDefault(); saveDraft(draft) }}
        >
          <p className="text-[13.5px] text-muted">
            {draft.outlining
              ? 'Click on the map to outline the area. Click the first point to close the shape.'
              : 'Drag a point to move it. Click a point to remove it.'}
          </p>
          <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            {draft.shapes.map((shape, i) => (
              <li key={shape.key} className="flex items-center gap-2 text-[13.5px]">
                Shape {i + 1}
                <Button aria-label={`Remove shape ${i + 1}`} disabled={pending} onClick={() => change({ shapes: draft.shapes.filter(s => s !== shape) })}>Remove</Button>
              </li>
            ))}
            {draft.started && (
              <li><Button disabled={pending} onClick={stopOutlining}>Drop unfinished shape</Button></li>
            )}
            {!draft.outlining && (
              <li><Button disabled={pending} onClick={() => change({ outlining: true })}>{draft.shapes.length === 0 ? 'Draw a shape' : 'Add another shape'}</Button></li>
            )}
          </ul>
          {(draft.areaId == null || gone) && (
            <div className="mt-3 max-w-sm">
              <Labelled label="Area name"><input className={INPUT} disabled={pending} value={draft.name} onChange={e => change({ name: e.target.value })} /></Labelled>
            </div>
          )}
          <ErrorText>{error}</ErrorText>
          <div className="mt-3 flex gap-2">
            <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : gone ? 'Save as a new area' : 'Save'}</Button>
            <Button disabled={pending} onClick={() => open(null)}>Cancel</Button>
          </div>
        </form>
      )}

      {areas.length > 0 && (
        <div className={ROWS}>
          <div aria-hidden className={`hidden h-[34px] items-center gap-x-4 bg-background px-4 text-xs font-medium text-muted lg:grid ${COLUMNS}`}>
            <span>Area</span><span>Prices</span>
          </div>
          <ul className="divide-y divide-line-soft">
            {areas.map((area) => {
              const prices = entries.filter(e => e.areaId === area.id).length
              return (
                <li key={area.id} data-area={area.id} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 lg:grid ${COLUMNS}`}>
                  {renaming?.id === area.id ? (
                    <form className="col-span-3 flex w-full max-w-lg flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); saveName(area, renaming.name) }}>
                      <input
                        aria-label="New name" autoFocus className={`${INPUT} min-w-0 flex-1`} disabled={pending}
                        value={renaming.name} onChange={e => setRenaming({ ...renaming, name: e.target.value })}
                      />
                      <Button size="sm" tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
                      <Button size="sm" disabled={pending} onClick={() => open(null)}>Cancel</Button>
                    </form>
                  ) : (
                    <>
                      <p className="min-w-0 break-words lg:contents">
                        <span className="min-w-0 break-words font-semibold">{area.name}</span>
                        <span className="text-muted lg:text-primary"><span className="lg:hidden"> · </span>{prices} {prices === 1 ? 'price' : 'prices'}</span>
                      </p>
                      <div className="flex flex-wrap gap-2 lg:justify-end">
                        <Button size="sm" disabled={busy} onClick={() => { open(null); setRenaming({ id: area.id, name: area.name }) }}>Rename</Button>
                        <span className="hidden lg:contents">
                          <Button
                            size="sm" disabled={busy}
                            onClick={() => open({
                              areaId: area.id, name: area.name, outlining: false, started: false, stale: false,
                              shapes: area.shape.coordinates.map(([ring]) => drawn(ring)),
                            })}
                          >
                            Edit shape
                          </Button>
                        </span>
                        <Button size="sm" disabled={busy} onClick={() => { open(null); setDeleting(area.id) }}>Delete</Button>
                      </div>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {draft == null && <ErrorText>{error}</ErrorText>}

      {toDelete != null && (
        <DeleteArea
          guideId={guideId} area={toDelete} areas={areas} entries={entries}
          onStale={setError} onClose={() => { setDeleting(null); setError(null) }}
        />
      )}
    </section>
  )
}
