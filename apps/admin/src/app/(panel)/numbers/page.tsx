import { readNumbers } from '@fa/core/numbers/read'
import { NUMBERS_TABS, NumbersScreen } from '@/components/numbers/numbers-screen'
import { pickTab } from '@/components/ui/tabs'
import { ownerPage } from '@/lib/panel-page'

type Search = Record<string, string | string[] | undefined>
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined)

export default ownerPage<{ searchParams: Promise<Search> }>(async ({ searchParams }) => {
  const search = await searchParams
  const input = { period: one(search.period), from: one(search.from), to: one(search.to) }
  const numbers = await readNumbers(input)
  // The tabs keep the period of the address; the period picker keeps the tab.
  return <NumbersScreen numbers={numbers} tab={pickTab(search.tab, NUMBERS_TABS)} keep={input} />
})
