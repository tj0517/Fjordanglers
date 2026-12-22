import { formatCents } from '@fa/db/shared/format-price'
import { splitGuidePrice } from '@fa/db/shared/guides/price'
import { validityText } from '@/lib/guide-text'
import type { PriceView } from '@/lib/guide-view'
import { INPUT, SMALL_LABEL } from '@/components/ui/controls'
import { ROWS } from '@/components/ui/table'

/** Pieces of a price-list entry, shared by the price list and the question about an area's prices. */

export interface AreaName { id: string; name: string }

/** 1 = a day price (FA-A.26). */
const daysText = (days: number | undefined) => (days == null || days === 1 ? 'per day' : `whole trip of ${days} days`)

const areaText = (areas: AreaName[], id: string | null) =>
  id == null ? 'All areas' : areas.find(a => a.id === id)?.name ?? 'Deleted area'

export type Content = Pick<PriceView, 'name' | 'areaId' | 'currency' | 'days' | 'validFrom' | 'validTo' | 'prices'>

/** The name of an entry and, under it, what it is valid for. */
export function EntryHead({ entry, areas }: { entry: Content; areas: AreaName[] }) {
  return (
    <>
      <p className="break-words text-[13.5px] font-semibold">{entry.name}</p>
      <p className="break-words text-[12.5px] text-muted">
        {entry.currency} · {daysText(entry.days)} · {areaText(areas, entry.areaId)} · {validityText(entry.validFrom, entry.validTo)}
      </p>
    </>
  )
}

const anglersText = (anglers: number) => `${anglers} ${anglers === 1 ? 'angler' : 'anglers'}`

/** An entry inside a question (two prices, deleting an area): narrow, one line per number of anglers. */
export function EntryText({ entry, areas }: { entry: Content; areas: AreaName[] }) {
  return (
    <>
      <EntryHead entry={entry} areas={areas} />
      <ul className="my-1.5 grid gap-1">
        {entry.prices.map(p => (
          <li key={p.anglers} className="text-[13.5px]">
            {anglersText(p.anglers)} · <strong>{formatCents(p.priceCents, entry.currency)}</strong>
            <Preview cents={p.priceCents} currency={entry.currency} />
          </li>
        ))}
      </ul>
    </>
  )
}

const LINE_COLUMNS = 'lg:grid-cols-[28fr_18fr_18fr_18fr_18fr]'

/** The prices of one entry: a table on a computer, a list on a phone. */
export function PriceLines({ entry }: { entry: Content }) {
  return (
    <div className={ROWS}>
      <div aria-hidden className={`hidden h-[34px] items-center gap-x-4 bg-background px-4 text-xs font-medium text-muted lg:grid ${LINE_COLUMNS}`}>
        <span>Anglers</span>
        {['Price', 'client price', 'to the guide', 'FA deposit'].map(head => <span key={head} className="text-right">{head}</span>)}
      </div>
      <ul className="divide-y divide-line-soft">
        {entry.prices.map(p => (
          <li key={p.anglers} className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5 lg:grid ${LINE_COLUMNS}`}>
            <span className="lg:font-semibold">{anglersText(p.anglers)}</span>
            <span className="font-semibold lg:text-right lg:font-normal">{formatCents(p.priceCents, entry.currency)}</span>
            <Preview cents={p.priceCents} currency={entry.currency} columns />
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * The price rule of FA-A.10, as the person sees it before and after saving. `columns`: on a computer
 * the three amounts are cells of the table, and the words that name them are its head.
 */
export function Preview({ cents, currency, columns = false }: { cents: number; currency: string; columns?: boolean }) {
  const { clientCents, guideCents, depositCents } = splitGuidePrice(cents)
  const word = columns ? 'lg:hidden' : ''
  const amount = columns ? 'lg:block lg:text-right' : ''
  return (
    <span data-preview className={`block text-[12.5px] text-muted ${columns ? 'w-full lg:contents lg:text-[13.5px] lg:text-primary' : ''}`}>
      <span className={amount}><span className={word}>client price </span>{formatCents(clientCents, currency)}</span>
      <span className={word}> · </span>
      <span className={amount}><span className={word}>to the guide </span>{formatCents(guideCents, currency)}</span>
      <span className={word}> · </span>
      <span className={amount}><span className={word}>FA deposit </span>{formatCents(depositCents, currency)}</span>
    </span>
  )
}

export function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className={SMALL_LABEL}>{label}</span>{children}</label>
}

/** YYYY-MM-DD, or empty = no limit. */
export interface DateRange { validFrom: string; validTo: string }

export const rangeOf = (entry: Content): DateRange => ({ validFrom: entry.validFrom ?? '', validTo: entry.validTo ?? '' })

export const redated = (id: string, { validFrom, validTo }: DateRange) =>
  ({ id, validFrom: validFrom === '' ? null : validFrom, validTo: validTo === '' ? null : validTo })

export function Dates({ value, disabled, onChange }: { value: DateRange; disabled: boolean; onChange: (dates: DateRange) => void }) {
  const { validFrom, validTo } = value
  return (
    <>
      <Labelled label="Valid from"><input type="date" className={INPUT} disabled={disabled} value={validFrom} onChange={e => onChange({ validFrom: e.target.value, validTo })} /></Labelled>
      <Labelled label="Valid to"><input type="date" className={INPUT} disabled={disabled} value={validTo} onChange={e => onChange({ validFrom, validTo: e.target.value })} /></Labelled>
    </>
  )
}
