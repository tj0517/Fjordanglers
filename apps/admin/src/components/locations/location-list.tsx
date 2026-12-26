import { Link } from '@/components/ui/link'
import type { CountryListItem, LocationListItem } from '@fa/db/locations/read'
import { LOCATION_FIELD_KEYS } from '@fa/db/shared/locations/fields'
import { EmptyState } from '@/components/ui/states'
import { ROWS } from '@/components/ui/table'

/** Countries, and under each its places. */
export function LocationList({ countries }: { countries: CountryListItem[] }) {
  if (countries.length === 0) return <EmptyState title="No locations yet. Add a country first, then its places." />
  return (
    <ul className={ROWS}>
      {countries.flatMap(country => [
        <Row key={country.id} location={country} />,
        ...country.places.map(place => <Row key={place.id} location={place} place />),
      ])}
    </ul>
  )
}

function Row({ location, place = false }: { location: LocationListItem; place?: boolean }) {
  return (
    <li>
      <Link
        href={`/guides/locations/${location.id}`} data-location={location.id}
        className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 pr-4 text-primary transition-colors hover:bg-wash lg:min-h-[41px] lg:grid-cols-[34fr_34fr_16fr_16fr] lg:gap-x-4 lg:py-2 ${place ? 'pl-9' : 'pl-4'}`}
      >
        <span className={`min-w-0 break-words ${place ? '' : 'font-semibold'}`}>{location.name}</span>
        <span className="col-start-1 row-start-2 min-w-0 break-words text-[12.5px] text-muted lg:col-start-2 lg:row-start-1 lg:text-[13.5px]">
          {place && `first: ${location.first ?? '—'}`}
        </span>
        <span className="justify-self-end text-[12.5px] text-muted lg:col-start-3 lg:text-[13.5px]">{location.confirmed}/{LOCATION_FIELD_KEYS.length} ✓</span>
        <span className="col-start-2 row-start-2 justify-self-end text-[12.5px] font-semibold lg:col-start-4 lg:row-start-1 lg:text-[13.5px]">
          {location.waiting > 0 && `${location.waiting} to confirm`}
        </span>
      </Link>
    </li>
  )
}
