'use client'

/**
 * The sections of a page in /admin/pages (FA-7.02): order (move up / down), show / hide, delete
 * (after a confirmation), a link to each section's editor, and "Add section" from the list of types.
 * Each change is saved at once and the public page follows immediately.
 *
 * FA-7.12: a section drawn from a shared section says so and links to it; "Save as shared" turns a
 * page's own section into a shared one (types that may be shared only); "Add shared section" puts a
 * shared section at the end of the page, hidden like any new section.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { LandingActionResult } from '@fa/db/cms/landing-write'
import { RED, SelectInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import { useCms } from './cms-context'

export type SectionRow = {
  id: string
  typeLabel: string
  heading: string | null
  background: string
  visible: boolean
  /** False when the section's content fails its type's schema (or its type is unknown): the page skips it. */
  renders: boolean
  /** A visible "Your guides" in which visitors see nobody (FA-A.33). */
  noGuide?: boolean
  /** The shared section it draws (FA-7.12); null = its own content. */
  shared: { id: string; name: string } | null
  /** Its type may be shared ("Save as shared" is offered). */
  shareable: boolean
}

const BACKGROUND_LABEL: Record<string, string> = { cream: 'Cream', grain: 'Grain', salmon_band: 'Salmon band' }

const smallButton = 'px-3 py-1.5 rounded-xl text-xs font-semibold f-body disabled:opacity-30 disabled:cursor-not-allowed'
const smallButtonStyle = { border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D', background: '#FDFAF7' }

export function LandingSectionList({
  pageId,
  sections,
  types,
  sharedOptions = [],
}: {
  pageId: string
  sections: SectionRow[]
  types: { type: string; label: string; description: string }[]
  /** The shared sections "Add shared section" offers (FA-7.12). */
  sharedOptions?: { id: string; name: string; typeLabel: string }[]
}) {
  const { actions: { addSharedSectionToPage, deleteLandingSection, reorderLandingSections, saveSectionAsShared, setLandingSectionVisible }, links } = useCms()
  const router = useRouter()
  const [isPending, run] = useLockedAction()
  const [error, setError] = useState<string | null>(null)
  const [newType, setNewType] = useState(types[0]?.type ?? '')
  const [newShared, setNewShared] = useState(sharedOptions[0]?.id ?? '')

  function act(call: () => Promise<LandingActionResult>) {
    setError(null)
    run(async () => {
      const result = await call()
      if (!result.success) setError(result.error)
      router.refresh()
    })
  }

  function move(i: number, d: -1 | 1) {
    const ids = sections.map(s => s.id)
    const [id] = ids.splice(i, 1)
    if (id === undefined) return
    ids.splice(i + d, 0, id)
    act(() => reorderLandingSections(pageId, ids))
  }

  return (
    <div className="flex flex-col gap-4" data-testid="section-list">
      {sections.length === 0 && <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>No sections yet.</p>}
      <ol className="flex flex-col gap-2">
        {sections.map((s, i) => (
          <li
            key={s.id}
            data-testid={`section-row-${i}`}
            className="flex items-center gap-3 flex-wrap rounded-2xl px-4 py-3"
            style={{ background: s.visible ? '#FDFAF7' : 'rgba(10,46,77,0.04)', border: '1px solid rgba(10,46,77,0.08)' }}
          >
            <span className="text-xs font-bold tabular-nums f-body" style={{ color: 'rgba(10,46,77,0.4)' }}>{i + 1}</span>
            <div className="min-w-0 flex-1">
              <Link href={`${links.pages}/${pageId}/sections/${s.id}`} className="text-sm font-semibold f-body hover:underline" style={{ color: '#0A2E4D' }}>
                {s.heading ?? <em style={{ fontWeight: 400 }}>(no heading)</em>}
              </Link>
              <p className="text-[11px] f-body mt-0.5 flex gap-2 flex-wrap" style={{ color: 'rgba(10,46,77,0.5)' }}>
                <span>{s.typeLabel}</span>
                <span>· {BACKGROUND_LABEL[s.background] ?? s.background}</span>
                {!s.visible && <span className="font-semibold">· Hidden</span>}
                {s.shared != null && (
                  <span data-testid="shared-badge">
                    · Shared: <Link href={`${links.pages}/shared/${s.shared.id}`} className="underline font-semibold" style={{ color: '#B4532A' }}>{s.shared.name}</Link>
                  </span>
                )}
                {s.noGuide === true
                  ? <span className="font-semibold" style={{ color: RED }} data-testid="no-guide">· No guide is shown to visitors here: open the section and choose at least one guide who is on the site</span>
                  : !s.renders && <span className="font-semibold" style={{ color: RED }}>· Not shown: its content does not fit its type — open it to fix</span>}
              </p>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button type="button" className={smallButton} style={smallButtonStyle} disabled={isPending || i === 0} onClick={() => move(i, -1)} aria-label={`Move section ${i + 1} up`}>Move up</button>
              <button type="button" className={smallButton} style={smallButtonStyle} disabled={isPending || i === sections.length - 1} onClick={() => move(i, 1)} aria-label={`Move section ${i + 1} down`}>Move down</button>
              <button type="button" className={smallButton} style={smallButtonStyle} disabled={isPending} onClick={() => act(() => setLandingSectionVisible(s.id, !s.visible))} aria-label={`${s.visible ? 'Hide' : 'Show'} section ${i + 1}`}>
                {s.visible ? 'Hide' : 'Show'}
              </button>
              {s.shared == null && s.shareable && (
                <button
                  type="button"
                  className={smallButton}
                  style={smallButtonStyle}
                  disabled={isPending}
                  onClick={() => {
                    const name = window.prompt(`Save section ${i + 1} as a shared section — its name in the panel:`, s.heading ?? s.typeLabel)
                    if (name != null) act(() => saveSectionAsShared(s.id, name))
                  }}
                  aria-label={`Save section ${i + 1} as shared`}
                >
                  Save as shared
                </button>
              )}
              <button
                type="button"
                className={smallButton}
                style={{ ...smallButtonStyle, color: RED, borderColor: 'rgba(179,38,30,0.35)' }}
                disabled={isPending}
                onClick={() => {
                  if (window.confirm(`Delete section ${i + 1} “${s.heading ?? s.typeLabel}”? This cannot be undone here.`)) act(() => deleteLandingSection(s.id))
                }}
                aria-label={`Delete section ${i + 1}`}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ol>

      {error != null && <p role="alert" className="text-sm f-body" style={{ color: RED }}>{error}</p>}

      <div className="flex items-end gap-3 flex-wrap pt-2">
        <div className="min-w-[220px]">
          <label htmlFor="new-section-type" className="block text-xs font-semibold uppercase tracking-[0.16em] mb-2 f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>
            Add a section
          </label>
          <SelectInput id="new-section-type" value={newType} onChange={e => setNewType(e.target.value)}>
            {types.map(t => <option key={t.type} value={t.type}>{t.label} — {t.description}</option>)}
          </SelectInput>
        </div>
        <Link
          href={`${links.pages}/${pageId}/sections/new?type=${encodeURIComponent(newType)}`}
          className="px-5 py-3 rounded-2xl text-sm font-semibold f-body"
          style={{ background: '#0A2E4D', color: '#F8FAFB' }}
        >
          Add section
        </Link>
      </div>

      <div className="flex items-end gap-3 flex-wrap pt-2" data-testid="add-shared-section">
        <div className="min-w-[220px]">
          <label htmlFor="new-shared-section" className="block text-xs font-semibold uppercase tracking-[0.16em] mb-2 f-body" style={{ color: 'rgba(10,46,77,0.55)' }}>
            Add a shared section
          </label>
          {sharedOptions.length === 0 ? (
            <p className="text-sm f-body" style={{ color: 'rgba(10,46,77,0.5)' }}>
              None yet — <Link href={`${links.pages}/shared`} className="underline">create one</Link> or use “Save as shared” above.
            </p>
          ) : (
            <SelectInput id="new-shared-section" value={newShared} onChange={e => setNewShared(e.target.value)}>
              {sharedOptions.map(o => <option key={o.id} value={o.id}>{o.name} — {o.typeLabel}</option>)}
            </SelectInput>
          )}
        </div>
        {sharedOptions.length > 0 && (
          <button
            type="button"
            disabled={isPending || newShared === ''}
            onClick={() => act(() => addSharedSectionToPage(pageId, newShared))}
            className="px-5 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40"
            style={{ border: '1.5px solid #0A2E4D', color: '#0A2E4D' }}
          >
            Add shared section
          </button>
        )}
      </div>
    </div>
  )
}
