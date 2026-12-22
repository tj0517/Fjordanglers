'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { entriesClash, parsePrice, priceToText, readPriceForm, type PriceForm } from '@fa/db/shared/guides/price-form'
import { addPrice, decidePrice } from '@/actions/guides'
import type { PriceView } from '@/lib/guide-view'
import { STALE } from '@/lib/save-result'
import { useSave } from '@/lib/use-save'
import { Dates, EntryHead, EntryText, Labelled, PriceLines, Preview, rangeOf, redated, type AreaName, type Content, type DateRange } from './price-parts'
import { Source } from './source'
import { Button, CARD, ErrorText, INPUT, SECTION_TITLE, SMALL_LABEL } from '@/components/ui/controls'

const EMPTY_FORM: PriceForm = { name: '', areaId: '', currency: '', days: '1', validFrom: '', validTo: '', prices: [{ anglers: '', price: '' }] }

function formOf(entry: PriceView): PriceForm {
  return {
    name: entry.name, areaId: entry.areaId ?? '', currency: entry.currency, days: String(entry.days ?? 1), ...rangeOf(entry),
    prices: entry.prices.map(p => ({ anglers: String(p.anglers), price: priceToText(p.priceCents) })),
  }
}

/**
 * The guide's price list. `held` keeps an entry on the screen although the server no longer has it:
 * a new one being typed, or one somebody else decided about while this person was working on it.
 */
export function PriceList({ guideId, entries, areas }: { guideId: string; entries: PriceView[]; areas: AreaName[] }) {
  const [held, setHeld] = useState<string[]>([])
  const [added, setAdded] = useState(0)
  const hold = (id: string, on: boolean) => setHeld(ids => [...ids.filter(i => i !== id), ...(on ? [id] : [])])
  const ids = [...entries.map(e => e.id), ...held.filter(id => !entries.some(e => e.id === id))]

  return (
    <section aria-label="Price list" className="flex flex-col gap-4 lg:gap-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className={SECTION_TITLE}>Price list</h2>
        <Button tone="accent" onClick={() => { hold(`new-${added}`, true); setAdded(added + 1) }}>
          <Plus size={16} aria-hidden />Add entry
        </Button>
      </div>
      {ids.length === 0 && <p className="text-muted">—</p>}
      <div className="grid gap-4">
        {ids.map(id => (
          <Entry key={id} id={id} isNew={id.startsWith('new-')} guideId={guideId} entries={entries} areas={areas} onHold={hold} />
        ))}
      </div>
    </section>
  )
}

type Answer = { replace?: string[]; redate?: { id: string; validFrom: string | null; validTo: string | null }[] }

interface EntryProps {
  id: string; isNew: boolean; guideId: string; entries: PriceView[]; areas: AreaName[]
  onHold: (id: string, on: boolean) => void
}

function Entry({ id, isNew, guideId, entries, areas, onHold }: EntryProps) {
  const entry = entries.find(e => e.id === id)
  const [form, setForm] = useState<PriceForm | null>(isNew ? EMPTY_FORM : null)
  const [clash, setClash] = useState(false)
  // Told that somebody else decided about the entry: the next save adds what is typed as a new one.
  const [warned, setWarned] = useState(false)
  const { run, error, setError, pending } = useSave()

  const open = (next: PriceForm) => { onHold(id, true); setError(null); setClash(false); setWarned(false); setForm(next) }
  const close = () => { onHold(id, false); setError(null); setClash(false); setForm(null) }

  /** With a form: save what is typed. Without: confirm the entry as it is. */
  function save(typed: PriceForm | null, answer?: Answer) {
    if (entry == null && !isNew && !warned) {
      setWarned(true)
      return setError(STALE)
    }
    onHold(id, true)
    run(
      () => {
        if (typed == null) return decidePrice({ guideId, entryId: id, decision: { kind: 'confirm', answer } })
        // An entry that is gone was decided by somebody else: what is typed is saved as a new one.
        return entry == null
          ? addPrice({ guideId, form: typed, answer })
          : decidePrice({ guideId, entryId: id, decision: { kind: 'correct', form: typed, answer } })
      },
      (result) => {
        if (result.ok) return close()
        setClash(result.reason === 'clash')
        if (result.reason === 'stale') setWarned(true)
      },
    )
  }

  function decide(kind: 'reject' | 'withdraw') {
    onHold(id, true)
    run(() => decidePrice({ guideId, entryId: id, decision: { kind } }), (result) => { if (result.ok) close() })
  }

  const typed = form == null ? null : readPriceForm(form)
  const own = typed == null ? entry : typed.ok ? typed.entry : undefined
  const others = clash && own != null ? entries.filter(e => e.id !== id && e.decided != null && entriesClash(e, own)) : []

  return (
    <div data-price-entry className={`${CARD} px-4 py-3.5`}>
      {entry != null && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <div className="min-w-0">
              <EntryHead entry={entry} areas={areas} />
              <div className="text-[12.5px] text-muted [&>p]:inline">
                <Source source={entry.source} />
                <p> · {entry.decided == null ? 'proposed' : `✓ confirmed (${entry.decided})`}</p>
              </div>
            </div>
            {form == null && <div className="flex flex-wrap gap-2">
              {entry.decided == null && <Button size="sm" tone="primary" disabled={pending} onClick={() => save(null)}>Confirm</Button>}
              <Button size="sm" disabled={pending} onClick={() => open(formOf(entry))}>Correct</Button>
              <Button size="sm" disabled={pending} onClick={() => open({ ...formOf(entry), prices: [...formOf(entry).prices, { anglers: '', price: '' }] })}>
                Add number of anglers
              </Button>
              {entry.decided == null
                ? <Button size="sm" disabled={pending} onClick={() => decide('reject')}>Reject</Button>
                : <Button size="sm" disabled={pending} onClick={() => decide('withdraw')}>Withdraw</Button>}
            </div>}
          </div>
          <div className="mt-3"><PriceLines entry={entry} /></div>
        </>
      )}

      {form != null && (
        <form className={entry != null ? 'mt-4 border-t border-line pt-4' : ''} onSubmit={(e) => { e.preventDefault(); save(form) }}>
          <EntryForm form={form} areas={areas} disabled={pending} onChange={(next) => { setClash(false); setForm(next) }} />
          <div className="mt-3 flex gap-2">
            <Button tone="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
            <Button disabled={pending} onClick={close}>Cancel</Button>
          </div>
        </form>
      )}

      <ErrorText>{error}</ErrorText>
      {entry == null && form == null && error != null && <div className="mt-2"><Button onClick={close}>Close</Button></div>}
      {own != null && others.length > 0 && (
        <Clash
          own={own} others={others} areas={areas} disabled={pending}
          onReplace={() => save(form, { replace: others.map(o => o.id) })}
          onKeepBoth={(dates, redate) => {
            const moved = dates.validFrom !== (own.validFrom ?? '') || dates.validTo !== (own.validTo ?? '')
            const base = form ?? (entry != null && moved ? formOf(entry) : null)
            save(base == null ? null : { ...base, ...dates }, { redate })
          }}
        />
      )}
    </div>
  )
}

function EntryForm({ form, areas, disabled, onChange }: {
  form: PriceForm; areas: AreaName[]; disabled: boolean; onChange: (form: PriceForm) => void
}) {
  const setRow = (index: number, row: Partial<PriceForm['prices'][number]>) =>
    onChange({ ...form, prices: form.prices.map((p, i) => (i === index ? { ...p, ...row } : p)) })

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Labelled label="Name"><input className={INPUT} disabled={disabled} value={form.name} onChange={e => onChange({ ...form, name: e.target.value })} /></Labelled>
        <Labelled label="Area">
          <select className={INPUT} disabled={disabled} value={form.areaId} onChange={e => onChange({ ...form, areaId: e.target.value })}>
            <option value="">All areas</option>
            {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            {/* Somebody deleted it while this form was open: say so instead of showing another area. */}
            {form.areaId !== '' && !areas.some(a => a.id === form.areaId) && <option value={form.areaId}>Deleted area</option>}
          </select>
        </Labelled>
        <Labelled label="Currency"><input className={`${INPUT} uppercase`} maxLength={3} disabled={disabled} value={form.currency} onChange={e => onChange({ ...form, currency: e.target.value })} /></Labelled>
        <Labelled label="Days"><input className={INPUT} inputMode="numeric" disabled={disabled} value={form.days ?? '1'} onChange={e => onChange({ ...form, days: e.target.value })} /></Labelled>
        <Dates value={form} disabled={disabled} onChange={dates => onChange({ ...form, ...dates })} />
      </div>
      <div className="mt-3 grid gap-2">
        {form.prices.map((row, i) => {
          const cents = parsePrice(row.price)
          return (
            // Rows have no id of their own and are only added at the end or removed.
            <div key={i} data-price-row className="grid grid-cols-[5rem_minmax(0,1fr)_auto] items-end gap-2">
              <Labelled label="Anglers"><input className={INPUT} inputMode="numeric" disabled={disabled} value={row.anglers} onChange={e => setRow(i, { anglers: e.target.value })} /></Labelled>
              <Labelled label="Price for the group"><input className={INPUT} inputMode="decimal" disabled={disabled} value={row.price} onChange={e => setRow(i, { price: e.target.value })} /></Labelled>
              <Button disabled={disabled || form.prices.length === 1} onClick={() => onChange({ ...form, prices: form.prices.filter((_, j) => j !== i) })}>Remove</Button>
              {cents != null && <div className="col-span-3"><Preview cents={cents} currency={form.currency.trim().toUpperCase()} /></div>}
            </div>
          )
        })}
      </div>
      <div className="mt-2">
        <Button disabled={disabled} onClick={() => onChange({ ...form, prices: [...form.prices, { anglers: '', price: '' }] })}>Add number of anglers</Button>
      </div>
    </>
  )
}

interface ClashProps {
  own: Content; others: PriceView[]; areas: AreaName[]; disabled: boolean
  onReplace: () => void
  onKeepBoth: (own: DateRange, others: { id: string; validFrom: string | null; validTo: string | null }[]) => void
}

/** Two prices for the same thing (tj, 2026-12-19): replace the old one, or keep both with other dates. */
function Clash({ own, others, areas, disabled, onReplace, onKeepBoth }: ClashProps) {
  const [dates, setDates] = useState<{ own: DateRange; others: Record<string, DateRange> } | null>(null)
  const one = others.length === 1

  return (
    <div role="group" aria-label="Two prices for the same thing" className="mt-3 rounded-control border border-control bg-wash px-3 py-3 lg:px-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <p className={SMALL_LABEL}>New</p>
          <EntryText entry={own} areas={areas} />
          {dates != null && <div className="grid grid-cols-2 gap-2"><Dates value={dates.own} disabled={disabled} onChange={next => setDates({ ...dates, own: next })} /></div>}
        </div>
        {others.map(other => (
          <div key={other.id} className="min-w-0">
            <p className={SMALL_LABEL}>Confirmed now</p>
            <EntryText entry={other} areas={areas} />
            {dates != null && (
              <div className="grid grid-cols-2 gap-2">
                <Dates
                  value={dates.others[other.id] ?? rangeOf(other)} disabled={disabled}
                  onChange={next => setDates({ ...dates, others: { ...dates.others, [other.id]: next } })}
                />
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {dates == null ? (
          <>
            <Button tone="primary" disabled={disabled} onClick={onReplace}>{one ? 'Replace the old one' : 'Replace the old ones'}</Button>
            <Button disabled={disabled} onClick={() => setDates({ own: rangeOf(own), others: {} })}>
              {one ? 'Keep both with different dates' : 'Keep all with different dates'}
            </Button>
          </>
        ) : (
          <>
            <Button
              tone="primary" disabled={disabled}
              onClick={() => onKeepBoth(dates.own, others.map(other => redated(other.id, dates.others[other.id] ?? rangeOf(other))))}
            >
              Save with these dates
            </Button>
            <Button disabled={disabled} onClick={() => setDates(null)}>Back</Button>
          </>
        )}
      </div>
    </div>
  )
}
