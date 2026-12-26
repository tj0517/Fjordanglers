import { CARD } from './ui/controls'
import { Crumbs, PageBody } from './ui/page'

/** A grey block in the place of something that is on its way. */
const Block = ({ className }: { className: string }) => <div className={`max-w-full rounded-[4px] bg-line-soft ${className}`} />

const Tabs = () => (
  <div className="flex h-11 items-center gap-5 lg:h-10 lg:gap-6">
    <Block className="h-3.5 w-20" /><Block className="h-3.5 w-16" /><Block className="h-3.5 w-16" />
  </div>
)

const Rows = ({ count = 8 }: { count?: number }) => (
  <div className={`${CARD} divide-y divide-line-soft`}>
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="flex items-center gap-6 px-4 py-4">
        <Block className="h-3.5 w-32 flex-none" /><Block className="h-3.5 w-full" /><Block className="hidden h-3.5 w-24 flex-none lg:block" />
      </div>
    ))}
  </div>
)

const Tiles = () => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
    {Array.from({ length: 6 }, (_, i) => <div key={i} className={`${CARD} flex flex-col gap-3 p-4`}><Block className="h-3 w-20" /><Block className="h-6 w-14" /></div>)}
  </div>
)

/** A conversation beside its reply box, as on the card of an inquiry. */
const Talk = () => (
  <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-6">
    <Rows count={5} />
    <div className={`${CARD} flex flex-col gap-3 p-4`}><Block className="h-3.5 w-24" /><Block className="h-32 w-full" /><Block className="h-9 w-28" /></div>
  </div>
)

const WITH_TILES = ['/numbers', '/week', '/finances', '/ads', '/quality']

/** Instead of a screen that is still on its way (FA-A.43): its head, tiles and rows in grey. The menu stays beside it. */
export function ScreenSkeleton({ path }: { path: string }) {
  const card = /^\/inquiries\/[^/]+$/.test(path)
  return (
    <div role="status" aria-label="Loading" data-skeleton="screen" className="flex flex-1 flex-col">
      <Crumbs trail={[]} />
      <div className={`flex flex-col gap-3.5 border-b border-line bg-surface px-4 pt-4 lg:gap-5 lg:px-8 lg:pt-6 ${card || path === '/inquiries' ? '' : 'pb-4 lg:pb-6'}`}>
        <div className="flex flex-col gap-2.5 py-1"><Block className="h-3 w-28" /><Block className="h-6 w-56" />{card && <Block className="h-3.5 w-72" />}</div>
        {(card || path === '/inquiries') && <Tabs />}
      </div>
      <PageBody>
        {WITH_TILES.includes(path) && <Tiles />}
        {card ? <Talk /> : <Rows />}
      </PageBody>
    </div>
  )
}

/** The same for one tab of a card, under its head. */
export function TabSkeleton({ talk }: { talk: boolean }) {
  return <div role="status" aria-label="Loading" data-skeleton="tab" className="flex flex-col gap-4 lg:gap-5">{talk ? <Talk /> : <Rows count={6} />}</div>
}
