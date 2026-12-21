import { readNumbers } from '@fa/core/numbers/read'
import { NumbersScreen } from '@/components/numbers/numbers-screen'
import { ownerPage } from '@/lib/panel-page'

type Search = Record<string, string | string[] | undefined>
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined)

export default ownerPage<{ searchParams: Promise<Search> }>(async ({ searchParams }) => {
  const search = await searchParams
  const numbers = await readNumbers({ period: one(search.period), from: one(search.from), to: one(search.to) })
  return <NumbersScreen numbers={numbers} />
})
