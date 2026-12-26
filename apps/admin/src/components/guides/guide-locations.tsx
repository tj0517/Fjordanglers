import { Link } from '@/components/ui/link'
import type { GuideLocation } from '@fa/db/locations/read'
import { rankText } from '@/lib/location-text'
import { FIELD_GRID } from './field-grid'

/** Where the guide is the first choice or a backup. Only shown here: it is set on the location (FA-A.17). */
export function GuideLocations({ locations }: { locations: GuideLocation[] }) {
  return (
    <div data-guide-locations className={FIELD_GRID}>
      <p className="min-w-0 text-[12.5px] text-muted lg:text-[13.5px]">Locations</p>
      <div className="col-span-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
        {locations.length === 0 ? <span className="text-muted">—</span> : (
          <ul>
            {locations.map(l => (
              <li key={l.id} className="break-words">
                <Link href={`/guides/locations/${l.id}`} className="underline underline-offset-2">{l.name}</Link>
                <span className="text-muted">{l.country != null && ` · ${l.country}`} · {rankText(l.rank)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
