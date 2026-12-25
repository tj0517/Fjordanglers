import { warsawToday } from '@fa/core/inquiries/dates'
import { readAdsScreen } from '@fa/core/money/read'
import { AdsScreen } from '@/components/money/ads-screen'
import { ownerPage } from '@/lib/panel-page'

type Search = Record<string, string | string[] | undefined>
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined)

export default ownerPage<{ searchParams: Promise<Search> }>(async ({ searchParams }) => {
  const search = await searchParams
  const data = await readAdsScreen({ period: one(search.period), from: one(search.from), to: one(search.to) })
  return <AdsScreen data={data} year={warsawToday().slice(0, 4)} />
})
