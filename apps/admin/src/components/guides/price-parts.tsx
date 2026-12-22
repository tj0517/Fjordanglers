import { formatCents } from '@fa/db/shared/format-price'
import { splitGuidePrice } from '@fa/db/shared/guides/price'
import { validityText } from '@/lib/guide-text'
import type { PriceView } from '@/lib/guide-view'
import { INPUT, SMALL_LABEL } from '@/components/ui/controls'

/** Pieces of a price-list entry, shared by the price list and the question about an area's prices. */

export interface AreaName { id: string; name: string }

/** 1 = a day price (FA-A.26). */
const daysText = (days: number | undefined) => (days == null || days === 1 ? 'per day' : `whole trip of ${days} days`)

const areaText = (areas: AreaName[], id: string | null) =>
  id == null ? 'All areas' : areas.find(a => a.id === id)?.name ?? 'Deleted area'

export type Content = Pick<PriceView, 'name' | 'areaId' | 'currency' | 'days' | 'validFrom' | 'validTo' | 'prices'>

export function EntryText({ entry, areas }: { entry: Content; areas: AreaName[] }) {
  return (
    <>
      <p className="text-sm font-semibold f-body text-foreground break-words">
        {entry.name} <span className="font-normal text-foreground/55">
          · {entry.currency} · {daysText(entry.days)} · {areaText(areas, entry.areaId)} · {validityText(entry.validFrom, entry.validTo)}
        </span>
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
export function Preview({ cents, currency }: { cents: number; currency: string }) {
  const { clientCents, guideCents, depositCents } = splitGuidePrice(cents)
  return (
    <span data-preview className="block text-xs text-foreground/45">
      client price {formatCents(clientCents, currency)} · to the guide {formatCents(guideCents, currency)} · FA deposit {formatCents(depositCents, currency)}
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
