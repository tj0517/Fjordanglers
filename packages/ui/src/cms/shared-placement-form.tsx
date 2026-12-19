'use client'

/**
 * A section of a page that draws a shared section (FA-7.12): here only what stays the page's own —
 * background and visibility. The content is edited once, in the shared section; "Detach" gives this
 * page its own copy (photos included) that lives on separately.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FieldLabel, RED, SelectInput } from '../editor-fields'
import { useLockedAction } from '../use-locked-action'
import { LANDING_BACKGROUNDS, type LandingBackground } from '@fa/db/shared/landing/page'
import { useCms } from './cms-context'

const BACKGROUND_LABEL: Record<LandingBackground, string> = { cream: 'Cream', grain: 'Grain (photo texture)', salmon_band: 'Salmon band' }

export function SharedPlacementForm({
  pageId,
  sectionId,
  shared,
  initial,
}: {
  pageId: string
  sectionId: string
  shared: { id: string; name: string; heading: string | null; usedOnCount: number }
  initial: { background: LandingBackground; visible: boolean }
}) {
  const { actions: { detachSharedSection, saveSharedSectionPlacement }, links } = useCms()
  const router = useRouter()
  const [background, setBackground] = useState<LandingBackground>(initial.background)
  const [visible, setVisible] = useState(initial.visible)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [isPending, run] = useLockedAction()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setMessage(null)
    run(async () => {
      const r = await saveSharedSectionPlacement(sectionId, { background, visible })
      if (!r.success) {
        setError(r.error)
        return
      }
      setMessage(r.changed ? 'Saved. The public page shows the change now.' : 'Nothing was changed.')
      router.refresh()
    })
  }

  function detach() {
    if (!window.confirm(`Detach this section from “${shared.name}”? This page gets its own copy, photos included; later edits of the shared section will not reach it.`)) return
    setError(null)
    setMessage(null)
    run(async () => {
      const r = await detachSharedSection(sectionId)
      if (!r.success) {
        setError(r.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" data-testid="shared-placement-form">
      <div data-testid="shared-notice" className="rounded-2xl px-4 py-3 text-sm f-body" style={{ background: 'rgba(230,126,80,0.1)', color: '#0A2E4D' }}>
        <p>
          <strong>This section is shared: “{shared.name}”</strong>{shared.heading != null && <> — {shared.heading}</>}. Its content is
          the same on {shared.usedOnCount === 1 ? 'this page only' : `${shared.usedOnCount} pages`} and is edited in one place.
        </p>
        <Link href={`${links.pages}/shared/${shared.id}`} className="mt-1 inline-block underline font-semibold">Edit the shared content →</Link>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="section-background" required>Background on this page</FieldLabel>
          <SelectInput id="section-background" value={background} onChange={e => setBackground(e.target.value as LandingBackground)}>
            {LANDING_BACKGROUNDS.map(b => <option key={b} value={b}>{BACKGROUND_LABEL[b]}</option>)}
          </SelectInput>
        </div>
        <div className="flex items-end">
          <label className="inline-flex items-center gap-3 text-sm f-body pb-3" style={{ color: '#0A2E4D' }}>
            <input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} data-testid="section-visible" />
            Section is shown on this page
          </label>
        </div>
      </div>

      {error != null && <p role="alert" data-testid="form-error" className="text-sm f-body px-4 py-3 rounded-2xl" style={{ background: 'rgba(179,38,30,0.08)', color: RED }}>{error}</p>}
      {message != null && <p role="status" className="text-sm f-body" style={{ color: '#1F6B3A' }}>{message}</p>}

      <div className="flex items-center gap-3 flex-wrap">
        <button type="submit" disabled={isPending} className="px-6 py-3 rounded-2xl text-sm font-semibold f-body transition-all hover:brightness-90 disabled:opacity-40" style={{ background: '#0A2E4D', color: '#F8FAFB' }}>
          {isPending ? 'Saving…' : 'Save'}
        </button>
        <button type="button" disabled={isPending} onClick={detach} className="px-4 py-3 rounded-2xl text-sm font-semibold f-body disabled:opacity-40" style={{ border: '1.5px solid rgba(10,46,77,0.2)', color: '#0A2E4D' }}>
          Detach — give this page its own copy
        </button>
        <Link href={`${links.pages}/${pageId}`} className="text-sm f-body underline" style={{ color: 'rgba(10,46,77,0.55)' }}>Back to the page</Link>
      </div>
    </form>
  )
}
