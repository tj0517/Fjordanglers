'use client'

import { useState } from 'react'
import { saveLocationGuides } from '@/actions/locations'
import { FIELD_GRID } from '@/components/guides/field-grid'
import { Button, ErrorText, INPUT } from '@/components/ui/controls'
import { rankText } from '@/lib/location-text'
import { useSave } from '@/lib/use-save'

interface GuideName { id: string; name: string }
interface Props {
  locationId: string
  /** In order, the first choice first. */
  guides:     GuideName[]
  /** Every guide there is. */
  all:        GuideName[]
}

/** Who guides here: one first choice, then backups in order. The only place where this is set. */
export function GuidesPicker({ locationId, guides, all }: Props) {
  /**
   * `from`: the list the person started from; somebody else's change since then is refused, not overwritten.
   * `warned`: the person was told of it, so the next save goes on top of the list shown now.
   */
  const [draft, setDraft] = useState<{ ids: string[]; from: string[]; warned: boolean } | null>(null)
  const { run, error, setError, pending } = useSave()
  const current = guides.map(g => g.id)
  const nameOf = (id: string) => all.find(g => g.id === id)?.name ?? guides.find(g => g.id === id)?.name ?? ''
  const change = (ids: string[]) => setDraft(d => (d == null ? d : { ...d, ids }))

  function save({ ids, from, warned }: NonNullable<typeof draft>) {
    run(() => saveLocationGuides({ locationId, guides: ids, expected: warned ? current : from }), (result) => {
      if (result.ok) setDraft(null)
      else if (result.reason === 'stale') setDraft({ ids, from, warned: true })
    })
  }

  return (
    <div data-location-guides className={FIELD_GRID}>
      <p className="min-w-0 text-[12.5px] text-muted lg:text-[13.5px]">First choice and backups</p>
      <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
        {guides.length === 0 ? <span className="text-muted">—</span> : (
          <ol className="flex flex-wrap gap-x-5 gap-y-1">
            {guides.map((g, i) => <li key={g.id}>{i + 1}. {g.name}{i > 0 && <span className="text-muted"> ({rankText(i + 1)})</span>}</li>)}
          </ol>
        )}

        {draft != null && (
          <form className="mt-3" onSubmit={(e) => { e.preventDefault(); save(draft) }}>
            {draft.ids.length > 0 && (
              <ol className="mb-2 grid gap-2">
                {draft.ids.map((id, i) => (
                  <li key={id} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 break-words">{i + 1}. {nameOf(id)} <span className="text-muted">({rankText(i + 1)})</span></span>
                    <Button size="sm" disabled={pending || i === 0} aria-label={`Move ${nameOf(id)} up`} onClick={() => change(draft.ids.with(i, draft.ids[i - 1]).with(i - 1, id))}>Up</Button>
                    <Button size="sm" disabled={pending} aria-label={`Remove ${nameOf(id)}`} onClick={() => change(draft.ids.filter(other => other !== id))}>Remove</Button>
                  </li>
                ))}
              </ol>
            )}
            <select
              aria-label="Add a guide" className={INPUT} value="" disabled={pending}
              onChange={(e) => { if (e.target.value !== '') change([...draft.ids, e.target.value]) }}
            >
              <option value="">Add a guide…</option>
              {all.filter(g => !draft.ids.includes(g.id)).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <div className="mt-2 flex gap-2">
              <Button size="sm" tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
              <Button size="sm" disabled={pending} onClick={() => { setError(null); setDraft(null) }}>Cancel</Button>
            </div>
          </form>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      {draft == null && (
        <div className="col-start-2 row-start-1 lg:col-start-3">
          <Button size="sm" onClick={() => { setError(null); setDraft({ ids: current, from: current, warned: false }) }}>Change</Button>
        </div>
      )}
    </div>
  )
}
