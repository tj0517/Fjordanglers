import { PageHeader, type Crumb } from '@/components/ui/page'
import { Tabs } from '@/components/ui/tabs'

const TABS = [
  { key: 'pages', label: 'Pages', href: '/pages' },
  { key: 'shared', label: 'Shared sections and season calendars', href: '/pages/shared' },
]

/** The head of the two lists of Pages: two routes drawn as tabs. */
export function PagesHeader({ active, crumbs }: { active: 'pages' | 'shared'; crumbs: Crumb[] }) {
  return <PageHeader crumbs={crumbs} label="FjordAnglers Admin" title="Pages" tabs={<Tabs items={TABS} active={active} path="/pages" />} />
}
