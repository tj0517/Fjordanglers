import { Link } from '@/components/ui/link'
import type { LandingPageListItem } from '@fa/db/landing-admin'
import { getHubForSlug } from '@fa/db/shared/destinations'
import { pageStateText, pageTree, type PageCountry } from '@fa/db/shared/landing/page-tree'
import { buttonClass, CARD, SECTION_TITLE } from '@/components/ui/controls'
import { StateBadge } from './state-badge'

const COLUMNS = 'lg:grid-cols-[48fr_36fr_16fr]'

/** Country → its pages. */
export function PageTree({ pages }: { pages: LandingPageListItem[] }) {
  return pageTree(pages).map(country => <Country key={country.slug} country={country} />)
}

function Country({ country }: { country: PageCountry<LandingPageListItem> }) {
  return (
    <section aria-label={country.name} data-country={country.slug} data-count={country.pages.length} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className={SECTION_TITLE}>
          {country.name} <span className="font-normal text-muted">({country.pages.length})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/pages/countries/${country.slug}`} className={buttonClass('plain', 'sm')}>Country settings</Link>
          {/* A hub the code does not know has no settings to make a page with. */}
          {getHubForSlug(country.slug) != null && <Link href={`/pages/countries/${country.slug}/new`} className={buttonClass('plain', 'sm')}>New page</Link>}
        </div>
      </div>
      {country.pages.length === 0 ? <p className="text-[13.5px] text-muted">No pages yet.</p> : (
        <div className={`overflow-hidden text-[13.5px] ${CARD}`}>
          <div aria-hidden className={`hidden h-[34px] items-center border-b border-line bg-background text-xs font-medium text-muted lg:grid ${COLUMNS}`}>
            <span className="px-4">Page</span><span className="px-4">Address</span><span className="px-4">State</span>
          </div>
          <Rows pages={country.pages} />
        </div>
      )}
    </section>
  )
}

function Rows({ pages }: { pages: LandingPageListItem[] }) {
  return (
    <ul className="divide-y divide-line-soft">
      {pages.map(page => (
        <li key={page.id}>
          <Link
            href={`/pages/${page.id}`} data-page={page.id}
            className={`grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 text-primary transition-colors hover:bg-wash lg:gap-0 lg:px-0 lg:py-2.5 ${COLUMNS}`}
          >
            <span className="min-w-0 break-words font-semibold lg:px-4">{page.h1}</span>
            <span className="col-span-2 row-start-2 min-w-0 break-words text-[12.5px] text-muted lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:px-4 lg:text-[13.5px]">{page.path ?? 'No address'}</span>
            <span className="col-start-2 row-start-1 max-w-40 justify-self-end text-right lg:col-start-3 lg:max-w-none lg:justify-self-start lg:px-4 lg:text-left">
              <StateBadge off={!page.visible}>{pageStateText(page)}</StateBadge>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
