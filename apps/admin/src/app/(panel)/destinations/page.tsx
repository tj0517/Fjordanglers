import { readDestinations } from '@fa/core/destinations/read'
import { readCountryComparison } from '@fa/core/money/read'
import { DestinationsScreen } from '@/components/destinations/destinations-screen'
import { staffPage } from '@/lib/panel-page'
import { periodOf, type Search } from '@/lib/search-params'

export default staffPage<{ searchParams: Promise<Search> }>(async ({ searchParams }) => {
  const period = periodOf(await searchParams)
  const [destinations, comparison] = await Promise.all([readDestinations(), readCountryComparison(period)])
  return <DestinationsScreen destinations={destinations} comparison={comparison} />
})
