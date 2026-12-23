import type { PriceLine } from '@fa/db/shared/locations/price-lines'
import { FIELD_GRID } from '@/components/guides/field-grid'
import { priceLabel, priceText } from '@/lib/location-text'

/** What a client pays, worked out from the price lists of the location's guides; never typed here. */
export function ClientPrices({ prices }: { prices: PriceLine[] }) {
  return (
    <>
      <PriceRow label="Day trip" lines={prices.filter(p => p.days === 1)} />
      <PriceRow label="Multi-day trip" lines={prices.filter(p => p.days > 1)} />
    </>
  )
}

function PriceRow({ label, lines }: { label: string; lines: PriceLine[] }) {
  return (
    <div data-price={label} className={FIELD_GRID}>
      <p className="min-w-0 text-[12.5px] text-muted lg:text-[13.5px]">{label}</p>
      <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
        {lines.length === 0 ? <span className="text-muted">—</span> : (
          <ul>
            {lines.map((line) => {
              const what = priceLabel(line)
              return <li key={`${what} ${line.currency}`} className="break-words"><span className="text-muted">{what}:</span> {priceText(line)}</li>
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
