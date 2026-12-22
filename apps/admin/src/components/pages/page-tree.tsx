import Link from 'next/link'
import type { LandingPageListItem } from '@fa/db/landing-admin'
import { getHubForSlug } from '@fa/db/shared/destinations'
import { pageStateText, pageTree, type PageCountry } from '@fa/db/shared/landing/page-tree'
import { buttonClass, CARD } from '@/components/ui/controls'

const LINK = 'text-sm f-body text-foreground/55 underline hover:text-foreground'

/** Country → location → pages. */
export function PageTree({ pages }: { pages: LandingPageListItem[] }) {
  return (
    <div className="mt-6 flex flex-col gap-10">
      {pageTree(pages).map(country => <Country key={country.slug} country={country} />)}
    </div>
  )
}

function Country({ country }: { country: PageCountry<LandingPageListItem> }) {
  return (
    <section aria-label={country.name} data-country={country.slug} data-count={country.count}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-xl font-bold f-display text-foreground">
          {country.name} <span className="text-sm font-normal f-body text-foreground/45">({country.count})</span>
        </h2>
        <Link href={`/pages/countries/${country.slug}`} className={LINK}>Country settings</Link>
        {/* A hub the code does not know has no settings to make a page with. */}
        {getHubForSlug(country.slug) != null && <Link href={`/pages/countries/${country.slug}/new`} className={buttonClass()}>New page</Link>}
      </div>
      {country.count === 0 && <p className="text-sm f-body text-foreground/45">No pages yet.</p>}
      {country.hubPages.length > 0 && <Rows pages={country.hubPages} />}
      {country.locations.map(({ name, pages }) => (
        <div key={name ?? ''} role="group" aria-label={name ?? 'No location'} className="mt-4">
          {/* As typed, never in capitals: names that differ only in case must look different here. */}
          <h3 className="mb-1.5 text-sm font-semibold f-body text-foreground/55">{name ?? 'No location'}</h3>
          <Rows pages={pages} />
        </div>
      ))}
    </section>
  )
}

function Rows({ pages }: { pages: LandingPageListItem[] }) {
  return (
    <ul className={`divide-y divide-primary/8 overflow-hidden ${CARD}`}>
      {pages.map(page => (
        <li key={page.id}>
          <Link
            href={`/pages/${page.id}`} data-page={page.id}
            className="grid gap-x-4 gap-y-1 px-4 py-3 text-sm f-body text-foreground transition-colors hover:bg-primary/4 lg:grid-cols-[1.4fr_1.4fr_12rem] lg:px-5"
          >
            <span className="min-w-0 font-semibold break-words">{page.h1}</span>
            <span className="min-w-0 break-words text-foreground/55">{page.path ?? 'No address'}</span>
            <span className={page.visible ? 'text-foreground' : 'text-foreground/55'}>{pageStateText(page)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
