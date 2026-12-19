'use client'

import { useState } from 'react'
import { formatCents } from '@fa/db/shared/format-price'
import { splitGuidePrice } from '@fa/db/shared/guides/price'
import { entriesClash, parsePrice, priceToText, readPriceForm, type PriceForm } from '@fa/db/shared/guides/price-form'
import { addPrice, decidePrice } from '@/actions/guides'
import { validityText } from '@/lib/guide-text'
import type { PriceView } from '@/lib/guide-view'
import { STALE } from '@/lib/save-result'
import { useSave } from '@/lib/use-save'
import { Button, CARD, ErrorText, INPUT, SMALL_LABEL, Source } from './ui'

const EMPTY_FORM: PriceForm = { name: '', currency: '', validFrom: '', validTo: '', prices: [{ anglers: '', price: '' }] }

function formOf(entry: PriceView): PriceForm {
  return {
    name: entry.name, currency: entry.currency, validFrom: entry.validFrom ?? '', validTo: entry.validTo ?? '',
    prices: entry.prices.map(p => ({ anglers: String(p.anglers), price: priceToText(p.priceCents) })),
  }
}

/**
 * The guide's price list. `held` keeps an entry on the screen although the server no longer has it:
 * a new one being typed, or one somebody else decided about while this person was working on it.
 */
export function PriceList({ guideId, entries }: { guideId: string; entries: PriceView[] }) {
  const [held, setHeld] = useState<string[]>([])
  const [added, setAdded] = useState(0)
  const hold = (id: string, on: boolean) => setHeld(ids => [...ids.filter(i => i !== id), ...(on ? [id] : [])])
  const ids = [...entries.map(e => e.id), ...held.filter(id => !entries.some(e => e.id === id))]

  return (
    <section aria-label="Price list">
      <div className="mt-8 mb-2 flex items-center justify-between gap-4">
        <h2 className="text-foreground text-lg font-bold f-display">Price list</h2>
        <Button onClick={() => { hold(`new-${added}`, true); setAdded(added + 1) }}>Add entry</Button>
      </div>
      {ids.length === 0 && <p className="text-sm f-body text-foreground/30">—</p>}
      <div className="grid gap-3">
        {ids.map(id => (
          <Entry key={id} id={id} isNew={id.startsWith('new-')} guideId={guideId} entries={entries} onHold={hold} />
        ))}
      </div>
    </section>
  )
}

type Answer = { replace?: string[]; redate?: { id: string; validFrom: string | null; validTo: string | null }[] }

interface EntryProps {
  id: string; isNew: boolean; guideId: string; entries: PriceView[]
  onHold: (id: string, on: boolean) => void
}

function Entry({ id, isNew, guideId, entries, onHold }: EntryProps) {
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
  const own = typed == null ? entry : typed.ok ? { ...typed.entry, areaId: entry?.areaId ?? null } : undefined
  const others = clash && own != null ? entries.filter(e => e.id !== id && e.decided != null && entriesClash(e, own)) : []

  return (
    <div data-price-entry className={`${CARD} px-4 py-4 lg:px-5 ${entry != null && entry.decided == null ? 'border-accent/35' : ''}`}>
      {entry != null && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <EntryText entry={entry} />
            <Source source={entry.source} />
            <p className="text-xs f-body text-foreground/45">{entry.decided == null ? 'proposed' : `✓ confirmed (${entry.decided})`}</p>
          </div>
          {form == null && <div className="flex flex-wrap gap-2">
            {entry.decided == null && <Button tone="primary" disabled={pending} onClick={() => save(null)}>Confirm</Button>}
            <Button disabled={pending} onClick={() => open(formOf(entry))}>Correct</Button>
            <Button disabled={pending} onClick={() => open({ ...formOf(entry), prices: [...formOf(entry).prices, { anglers: '', price: '' }] })}>
              Add number of anglers
            </Button>
            {entry.decided == null
              ? <Button disabled={pending} onClick={() => decide('reject')}>Reject</Button>
              : <Button disabled={pending} onClick={() => decide('withdraw')}>Withdraw</Button>}
          </div>}
        </div>
      )}

      {form != null && (
        <form className={entry != null ? 'mt-4 border-t border-primary/8 pt-4' : ''} onSubmit={(e) => { e.preventDefault(); save(form) }}>
          <EntryForm form={form} disabled={pending} onChange={(next) => { setClash(false); setForm(next) }} />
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
          own={own} others={others} disabled={pending}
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

type Content = Pick<PriceView, 'name' | 'currency' | 'validFrom' | 'validTo' | 'prices'>

function EntryText({ entry }: { entry: Content }) {
  return (
    <>
      <p className="text-sm font-semibold f-body text-foreground break-words">
        {entry.name} <span className="font-normal text-foreground/55">· {entry.currency} · {validityText(entry.validFrom, entry.validTo)}</span>
      </p>
      <ul className="my-1.5 grid gap-1">
        {entry.prices.map(p => (
          <li key={p.anglers} className="text-sm f-body text-foreground">
            {p.anglers} {p.anglers === 1 ? 'angler' : 'anglers'} · <strong>{formatCents(p.priceCents, entry.currency)}</strong>
            <Preview cents={p.priceCents} currency={entry.currency} />
          </li>
        ))}
      </ul>
    </>
  )
}

/** The price rule of FA-A.10, as the person sees it before and after saving. */
function Preview({ cents, currency }: { cents: number; currency: string }) {
  const { clientCents, guideCents, depositCents } = splitGuidePrice(cents)
  return (
    <span data-preview className="block text-xs text-foreground/45">
      client price {formatCents(clientCents, currency)} · to the guide {formatCents(guideCents, currency)} · FA deposit {formatCents(depositCents, currency)}
    </span>
  )
}

function EntryForm({ form, disabled, onChange }: { form: PriceForm; disabled: boolean; onChange: (form: PriceForm) => void }) {
  const setRow = (index: number, row: Partial<PriceForm['prices'][number]>) =>
    onChange({ ...form, prices: form.prices.map((p, i) => (i === index ? { ...p, ...row } : p)) })

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Labelled label="Name"><input className={INPUT} disabled={disabled} value={form.name} onChange={e => onChange({ ...form, name: e.target.value })} /></Labelled>
        <Labelled label="Currency"><input className={`${INPUT} uppercase`} maxLength={3} disabled={disabled} value={form.currency} onChange={e => onChange({ ...form, currency: e.target.value })} /></Labelled>
        <Dates value={form} disabled={disabled} onChange={dates => onChange({ ...form, ...dates })} />
      </div>
      <div className="mt-3 grid gap-2">
        {form.prices.map((row, i) => {
          const cents = parsePrice(row.price)
          return (
            // Rows have no id of their own and are only added at the end or removed.
            <div key={i} data-price-row className="grid grid-cols-[5rem_1fr_auto] items-end gap-2">
              <Labelled label="Anglers"><input className={INPUT} inputMode="numeric" disabled={disabled} value={row.anglers} onChange={e => setRow(i, { anglers: e.target.value })} /></Labelled>
              <Labelled label="Price for the group"><input className={INPUT} inputMode="decimal" disabled={disabled} value={row.price} onChange={e => setRow(i, { price: e.target.value })} /></Labelled>
              <Button disabled={disabled || form.prices.length === 1} onClick={() => onChange({ ...form, prices: form.prices.filter((_, j) => j !== i) })}>Remove</Button>
              {cents != null && <div className="col-span-3 f-body"><Preview cents={cents} currency={form.currency.trim().toUpperCase()} /></div>}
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

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className={SMALL_LABEL}>{label}</span>{children}</label>
}

interface DateRange { validFrom: string; validTo: string }

function Dates({ value, disabled, onChange }: { value: DateRange; disabled: boolean; onChange: (dates: DateRange) => void }) {
  const { validFrom, validTo } = value
  return (
    <>
      <Labelled label="Valid from"><input type="date" className={INPUT} disabled={disabled} value={validFrom} onChange={e => onChange({ validFrom: e.target.value, validTo })} /></Labelled>
      <Labelled label="Valid to"><input type="date" className={INPUT} disabled={disabled} value={validTo} onChange={e => onChange({ validFrom, validTo: e.target.value })} /></Labelled>
    </>
  )
}

interface ClashProps {
  own: Content; others: PriceView[]; disabled: boolean
  onReplace: () => void
  onKeepBoth: (own: DateRange, others: { id: string; validFrom: string | null; validTo: string | null }[]) => void
}

/** Two prices for the same thing (tj, 2026-12-19): replace the old one, or keep both with other dates. */
function Clash({ own, others, disabled, onReplace, onKeepBoth }: ClashProps) {
  const range = (e: Content): DateRange => ({ validFrom: e.validFrom ?? '', validTo: e.validTo ?? '' })
  const [dates, setDates] = useState<{ own: DateRange; others: Record<string, DateRange> } | null>(null)
  const one = others.length === 1

  return (
    <div role="group" aria-label="Two prices for the same thing" className="mt-3 rounded-xl border border-accent/35 bg-accent/5 px-3 py-3 lg:px-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <p className={SMALL_LABEL}>New</p>
          <EntryText entry={own} />
          {dates != null && <div className="grid grid-cols-2 gap-2"><Dates value={dates.own} disabled={disabled} onChange={next => setDates({ ...dates, own: next })} /></div>}
        </div>
        {others.map(other => (
          <div key={other.id} className="min-w-0">
            <p className={SMALL_LABEL}>Confirmed now</p>
            <EntryText entry={other} />
            {dates != null && (
              <div className="grid grid-cols-2 gap-2">
                <Dates
                  value={dates.others[other.id] ?? range(other)} disabled={disabled}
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
            <Button disabled={disabled} onClick={() => setDates({ own: range(own), others: {} })}>
              {one ? 'Keep both with different dates' : 'Keep all with different dates'}
            </Button>
          </>
        ) : (
          <>
            <Button
              tone="primary" disabled={disabled}
              onClick={() => onKeepBoth(dates.own, others.map((other) => {
                const { validFrom, validTo } = dates.others[other.id] ?? range(other)
                return { id: other.id, validFrom: validFrom === '' ? null : validFrom, validTo: validTo === '' ? null : validTo }
              }))}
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
