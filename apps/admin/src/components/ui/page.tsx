import type { ReactNode } from 'react'
import { Link } from '@/components/ui/link'
import { EYEBROW } from './controls'

/** One step of the path in the top bar; the last one has no link. */
export type Crumb = [label: string, href?: string]

/**
 * The path in the top bar ("Inquiries / John Smith"). The page knows it, the bar belongs to the layout:
 * so the page draws it first, pulled up over the bar by the bar's own height. Plain markup, no state.
 */
export function Crumbs({ trail }: { trail: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="pointer-events-none sticky top-0 z-30 -mt-14 flex h-14 items-center pl-12 pr-3 text-[13px] text-muted lg:-mt-13 lg:h-13 lg:pl-8 lg:pr-64">
      <ol className="pointer-events-auto flex min-w-0 items-center gap-2">
        {trail.map(([label, href], i) => (
          <li key={`${i}-${label}`} className="flex min-w-0 items-center gap-2">
            {i > 0 && <span aria-hidden>/</span>}
            {i < trail.length - 1 && href != null
              ? <Link href={href} className="whitespace-nowrap hover:text-primary">{label}</Link>
              : <span aria-current={i === trail.length - 1 ? 'page' : undefined} className="truncate font-semibold text-primary">{label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  )
}

interface PageHeaderProps {
  crumbs:   Crumb[]
  /** The small line above the title. */
  label:    string
  title:    ReactNode
  sub?:     ReactNode
  /** Buttons on the right; at most one of them salmon. */
  actions?: ReactNode
  /** Always visible, between the title and the tabs (the summary of an inquiry). */
  below?:   ReactNode
  tabs?:    ReactNode
}

/** The head of every screen: path, small label, title, actions, and the tabs under them. */
export function PageHeader({ crumbs, label, title, sub, actions, below, tabs }: PageHeaderProps) {
  return (
    <>
      <Crumbs trail={crumbs} />
      <header className={`flex flex-col gap-3.5 border-b border-line bg-surface px-4 pt-4 lg:gap-5 lg:px-8 lg:pt-6 ${tabs == null ? 'pb-4 lg:pb-6' : ''}`}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
          <div className="flex min-w-0 flex-col gap-1">
            <span className={EYEBROW}>{label}</span>
            <h1 className="text-[22px] font-semibold leading-[1.3] tracking-[-0.01em] text-primary lg:text-2xl">{title}</h1>
            {sub != null && <div className="text-[13.5px] text-muted">{sub}</div>}
          </div>
          {actions != null && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {below}
        {tabs}
      </header>
    </>
  )
}

/** What is under the head: the content of the open tab. */
export function PageBody({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-1 flex-col gap-4 px-4 pb-8 pt-4 lg:gap-5 lg:px-8 lg:pb-10 lg:pt-6 ${className}`}>{children}</div>
}
