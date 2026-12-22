'use client'

import { useEffect, useRef, useState } from 'react'
import type { GuideArea } from '@fa/db/guides/areas'
import { clashGroups } from '@fa/db/shared/guides/area'
import { deleteArea } from '@/actions/guides'
import type { PriceView } from '@/lib/guide-view'
import { useSave } from '@/lib/use-save'
import { Dates, EntryText, rangeOf, redated, type DateRange } from './price-parts'
import { Button, ErrorText, SMALL_LABEL } from '@/components/ui/controls'

type Choice = 'all_areas' | 'history'

/** What happens to the prices of one clash: one side goes to history, or both stay with these dates. */
type Settled = { keep: 'moved' | 'current' } | { keep: 'both'; dates: Record<string, DateRange> }

/**
 * Deleting an area. With prices pinned to it the person makes one choice for all of them (tj,
 * 2026-12-20). Prices that cannot move to all areas because another one is valid there are shown next
 * to it, and nothing is deleted until each such pair is settled.
 */
export function DeleteArea({ guideId, area, areas, entries, onStale, onClose }: {
  guideId: string; area: GuideArea; areas: GuideArea[]; entries: PriceView[]
  /** The area may be gone, and this dialog with it: the message has to stand outside too. */
  onStale: (message: string) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [clash, setClash] = useState(false)
  const [answers, setAnswers] = useState<Record<string, Settled>>({})
  const { run, error, setError, pending } = useSave()

  useEffect(() => { dialog.current?.showModal() }, [])

  const pinned = entries.filter(e => e.areaId === area.id)
  const confirmed = (e: PriceView) => e.decided != null
  const groups = clash ? clashGroups(pinned.filter(confirmed), entries.filter(e => e.areaId == null && confirmed(e))) : []
  const keyOf = (group: (typeof groups)[number]) => group.moved[0].id
  const settled = groups.map(g => answers[keyOf(g)])

  function remove(choice: Choice | null) {
    const answer = {
      replace: groups.flatMap((g, i) => {
        const keep = settled[i]?.keep
        return keep === 'moved' ? g.current.map(e => e.id) : keep === 'current' ? g.moved.map(e => e.id) : []
      }),
      redate: groups.flatMap((g, i) => {
        const one = settled[i]
        return one?.keep === 'both' ? [...g.moved, ...g.current].map(e => redated(e.id, one.dates[e.id] ?? rangeOf(e))) : []
      }),
    }
    run(
      () => deleteArea({ guideId, areaId: area.id, version: area.version, pinned: pinned.map(e => e.id), choice, answer }),
      (result) => {
        if (result.ok) return onClose()
        if (result.reason === 'clash') setClash(true)
        if (result.reason === 'stale') { setClash(false); setAnswers({}); onStale(result.message) }
      },
    )
  }

  return (
    <dialog
      ref={dialog} aria-label={`Delete ${area.name}`}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-primary/8 bg-white px-4 py-5 backdrop:bg-primary/40 lg:px-6"
      onCancel={(e) => { e.preventDefault(); if (!pending) onClose() }}
    >
      <h3 className="text-foreground text-lg font-bold f-display break-words">Delete <span className="f-body">“{area.name}”</span>?</h3>

      {pinned.length > 0 && groups.length === 0 && (
        <>
          <p className="mt-2 text-sm f-body text-foreground/55">
            {pinned.length === 1 ? 'This price is' : `These ${pinned.length} prices are`} pinned to it. What happens to {pinned.length === 1 ? 'it' : 'them'}?
          </p>
          <ul className="mt-3 grid gap-3">
            {pinned.map(entry => (
              <li key={entry.id}>
                <EntryText entry={entry} areas={areas} />
                <p className="text-xs f-body text-foreground/45">{entry.decided == null ? 'proposed' : `✓ confirmed (${entry.decided})`}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      {groups.map((group, i) => {
        const key = keyOf(group)
        const answer = settled[i]
        const settle = (next: Settled) => { setError(null); setAnswers({ ...answers, [key]: next }) }
        const dates = answer?.keep === 'both' ? answer.dates : null
        const side = (label: string, list: PriceView[]) => (
          <div className="min-w-0">
            <p className={SMALL_LABEL}>{label}</p>
            {list.map(entry => (
              <div key={entry.id} className="mb-2">
                <EntryText entry={entry} areas={areas} />
                {dates != null && (
                  <div className="grid grid-cols-2 gap-2">
                    <Dates
                      value={dates[entry.id] ?? rangeOf(entry)} disabled={pending}
                      onChange={next => settle({ keep: 'both', dates: { ...dates, [entry.id]: next } })}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )
        const option = (label: string, next: Settled) => (
          <label className="flex items-center gap-2 text-sm f-body text-foreground">
            <input type="radio" name={`clash-${key}`} disabled={pending} checked={answer?.keep === next.keep} onChange={() => settle(next)} />
            {label}
          </label>
        )
        return (
          <div key={key} role="group" aria-label="Two prices for the same thing" className="mt-3 rounded-xl border border-accent/35 bg-accent/5 px-3 py-3 lg:px-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {side(`From ${area.name}`, group.moved)}
              {side('Already valid for all areas', group.current)}
            </div>
            <div className="mt-2 grid gap-1.5">
              {option(`Keep the price from ${area.name}`, { keep: 'moved' })}
              {option('Keep the price for all areas', { keep: 'current' })}
              {option('Keep both with different dates', { keep: 'both', dates: {} })}
            </div>
          </div>
        )
      })}

      <ErrorText>{error}</ErrorText>
      <div className="mt-4 flex flex-wrap gap-2">
        {pinned.length === 0 && <Button tone="primary" disabled={pending} onClick={() => remove(null)}>Delete area</Button>}
        {pinned.length > 0 && groups.length === 0 && (
          <>
            <Button disabled={pending} onClick={() => remove('all_areas')}>Move to all areas</Button>
            <Button disabled={pending} onClick={() => remove('history')}>Move to history</Button>
          </>
        )}
        {groups.length > 0 && (
          <>
            <Button tone="primary" disabled={pending || settled.some(s => s == null)} onClick={() => remove('all_areas')}>Delete area</Button>
            <Button disabled={pending} onClick={() => { setError(null); setClash(false); setAnswers({}) }}>Back</Button>
          </>
        )}
        <Button disabled={pending} onClick={onClose}>Cancel</Button>
      </div>
    </dialog>
  )
}
