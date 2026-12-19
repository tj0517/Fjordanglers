import { Fragment } from 'react'
import Link from 'next/link'
import type { CmsLinks } from './links'

type Crumb = { label: string; href: string }

/** The breadcrumb of the editor's screens: the app's home (if it has one), the list, the steps between, and this screen. */
export function Crumbs({ links, under = { label: 'Pages', href: links.pages }, steps = [], here }: {
  links: CmsLinks
  /** The list this screen belongs to: Pages unless said otherwise. */
  under?: Crumb
  steps?: Crumb[]
  here: string
}) {
  const trail = [...(links.home != null ? [links.home] : []), under, ...steps]
  return (
    <div className="flex items-center gap-2 mb-8 flex-wrap">
      {trail.map(({ label, href }) => (
        <Fragment key={href}>
          <Link href={href} className="text-xs f-body" style={{ color: 'rgba(10,46,77,0.38)' }}>{label}</Link>
          <span style={{ color: 'rgba(10,46,77,0.22)' }}>›</span>
        </Fragment>
      ))}
      <span className="text-xs f-body font-semibold" style={{ color: '#0A2E4D' }}>{here}</span>
    </div>
  )
}
